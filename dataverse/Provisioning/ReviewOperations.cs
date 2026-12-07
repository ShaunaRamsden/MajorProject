using System;
using System.Linq;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace Apsi.Dataverse
{
    public sealed partial class ProvisioningPlugin
    {
        internal static void SaveReview(IPluginExecutionContext context, IOrganizationService service, IOrganizationService reader)
        {
            var caller = context.InitiatingUserId;
            var operation = context.MessageName;
            var input = context.InputParameters;
            var create = operation == ReviewInput.ScheduleAction;
            var requestId = RequiredGuid(input, "RequestId").ToString("D");
            var expectedAssignment = RequiredGuid(input, "ExpectedAssignmentGeneration").ToString("D");
            var id = create ? Guid.Empty : RequiredGuid(input, "ReviewId");
            var current = create ? null : reader.Retrieve(ReviewInput.Table, id, new ColumnSet(Apprentice, "statecode"));
            var parent = create ? new EntityReference(Apprentice, RequiredGuid(input, "ApprenticeId"))
                : current!.GetAttributeValue<EntityReference>(Apprentice) ?? throw Refuse("The review apprentice could not be verified.");
            if (parent.LogicalName != Apprentice) throw Refuse("The review apprentice could not be verified.");
            var (owner, assignment, manager, team, administrator) = ResolveReviewAuthority(service, reader, caller, parent, operation);
            if (!create)
            {
                if (administrator) RequireRights(service, caller, current!.ToEntityReference(), AccessRights.WriteAccess);
                else RequireReadOnly(service, caller, current!.ToEntityReference());
            }

            var expectedRow = create ? "" : OptionalReviewText(input, "ExpectedRowVersion") ?? throw Refuse("Reload the review before editing.");
            var proposed = ReviewFields(input, operation, administrator);
            var hash = Fingerprint(operation, create ? parent.Id : id, expectedAssignment + ":" + expectedRow, null, proposed);
            var replay = FindOne(service, Receipt, "shaunar_requestid", requestId);
            if (replay != null)
            {
                if (replay.GetAttributeValue<EntityReference>("shaunar_initiator")?.Id != caller ||
                    replay.GetAttributeValue<string>("shaunar_operation") != operation ||
                    replay.GetAttributeValue<string>("shaunar_payloadhash") != hash)
                    throw Refuse("The request ID was already used with different inputs.");
                var replayId = Guid.Parse(replay.GetAttributeValue<string>("shaunar_resultrecordid"));
                reader.Retrieve(ReviewInput.Table, replayId, new ColumnSet(false));
                Confirm(context, requestId, replayId, parent.Id, null);
                return;
            }
            if (assignment.GetAttributeValue<string>(Generation) != expectedAssignment)
                throw Refuse("The manager assignment changed. Reload before saving.");
            ConditionalUpdate(service, assignment, new Entity(Assignment, assignment.Id)
            {
                ["shaunar_coordinationtoken"] = Guid.NewGuid().ToString("D"),
            });

            var columns = new ColumnSet(ReviewInput.RecordFields.Concat(new[] { Apprentice, "ownerid", "statecode", "versionnumber" }).ToArray());
            Entity? beforeUpdate = null;
            if (create)
            {
                if (!manager.HasValue || manager.Value == owner.Id)
                    throw Refuse("Assign an eligible manager before scheduling a review.");
                EnsureEnabled(service, owner.Id, false);
                EnsureEnabled(service, manager.Value, true);
                if (!administrator)
                {
                    proposed[ReviewInput.Reviewer] = service.Retrieve("systemuser", caller, new ColumnSet("fullname")).GetAttributeValue<string>("fullname");
                    proposed[ReviewInput.ReviewerUser] = new EntityReference("systemuser", caller);
                }
                ReviewInput.ValidateSchedule(proposed, true);
                proposed[ReviewInput.Status] = new OptionSetValue(ReviewInput.ScheduledChoice);
                proposed[Apprentice] = parent;
                proposed["ownerid"] = owner;
                id = service.Create(proposed);
                var target = new EntityReference(ReviewInput.Table, id);
                service.Execute(new GrantAccessRequest
                {
                    Target = target,
                    PrincipalAccess = new PrincipalAccess { Principal = team, AccessMask = AccessRights.ReadAccess },
                });
                VerifyManagedShare(service, target, team.Id, newlyCreated: true);
            }
            else
            {
                var before = reader.Retrieve(ReviewInput.Table, id, columns);
                beforeUpdate = before;
                if (before.RowVersion != expectedRow || before.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0 ||
                    before.GetAttributeValue<OptionSetValue>(ReviewInput.Status)?.Value != ReviewInput.ScheduledChoice ||
                    before.GetAttributeValue<EntityReference>(Apprentice)?.Id != parent.Id ||
                    before.GetAttributeValue<EntityReference>("ownerid")?.Id != owner.Id)
                    throw Refuse("The scheduled review, revision or owner could not be verified.");
                proposed.Id = id;
                if (operation == ReviewInput.EditAction &&
                    proposed.GetAttributeValue<string>(ReviewInput.Reviewer) != before.GetAttributeValue<string>(ReviewInput.Reviewer))
                    proposed[ReviewInput.ReviewerUser] = null;
                var target = before.ToEntityReference();
                var previousShares = VerifyManagedShare(service, target, team.Id);
                ConditionalUpdate(service, before, proposed);
                var currentShares = VerifyManagedShare(service, target, team.Id);
                if (!SameShares(previousShares, currentShares)) throw Refuse("Review shares changed during the update.");
            }

            var saved = service.Retrieve(ReviewInput.Table, id, columns);
            if (saved.GetAttributeValue<EntityReference>(Apprentice)?.Id != parent.Id ||
                saved.GetAttributeValue<EntityReference>("ownerid")?.Id != owner.Id ||
                saved.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0 ||
                !MatchesFields(proposed, saved, proposed.Attributes.Keys))
                throw Refuse("The review record and owner could not be confirmed.");
            if (beforeUpdate != null && !MatchesFields(beforeUpdate, saved, ReviewInput.RecordFields.Where(field => !proposed.Contains(field))))
                throw Refuse("An unrelated review field changed.");
            if (manager.HasValue) RequireReadOnly(service, manager.Value, saved.ToEntityReference());
            VerifyMembership(service, team.Id, manager);
            RecordReceipt(service, context, requestId, hash, id);
            Confirm(context, requestId, id, parent.Id, null);
        }

        internal static void ReadReviewAssignment(IPluginExecutionContext context, IOrganizationService service, IOrganizationService reader)
        {
            var parent = new EntityReference(Apprentice, RequiredGuid(context.InputParameters, "ApprenticeId"));
            var authority = ResolveReviewAuthority(service, reader, context.InitiatingUserId, parent, context.MessageName);
            if (!Guid.TryParse(authority.Assignment.GetAttributeValue<string>(Generation), out var revision) || revision == Guid.Empty)
                throw Refuse("The review assignment revision is unavailable.");
            context.OutputParameters["ApprenticeId"] = parent.Id;
            context.OutputParameters["AssignmentGeneration"] = revision;
            context.OutputParameters["Verified"] = true;
        }

        private static (EntityReference Owner, Entity Assignment, Guid? Manager, EntityReference Team, bool Administrator)
            ResolveReviewAuthority(IOrganizationService service, IOrganizationService reader, Guid caller, EntityReference parent, string operation)
        {
            var profile = reader.Retrieve(Apprentice, parent.Id, new ColumnSet("ownerid", "shaunar_dataverseuser", "statecode"));
            var owner = profile.GetAttributeValue<EntityReference>("ownerid");
            if (owner?.LogicalName != "systemuser" || owner.Id != profile.GetAttributeValue<EntityReference>("shaunar_dataverseuser")?.Id ||
                profile.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0 || owner.Id == caller)
                throw Refuse("The active apprentice and linked owner could not be verified.");

            var assignment = FindOne(service, Assignment, Apprentice, parent.Id)
                ?? throw Refuse("The review assignment is unavailable.");
            var manager = assignment.GetAttributeValue<EntityReference>(Manager)?.Id;
            var nativePrivilege = operation == ReviewInput.ReadAssignmentAction ? "Read"
                : operation == ReviewInput.ScheduleAction ? "Create" : "Write";
            var administrator = HasGlobalPrivileges(service, caller, new[] { "prvWriteshaunar_Apprentice", "prvAssignshaunar_Apprentice",
                "prvShareshaunar_Apprentice", $"prv{nativePrivilege}shaunar_ApprenticeReview" });
            var eligibleManager = !administrator && manager == caller;
            if (administrator || eligibleManager) EnsureEnabled(service, caller, !administrator);
            if (!ReviewInput.CanManage(administrator, eligibleManager, caller, manager, owner.Id, operation))
                throw Refuse("This caller cannot manage the apprentice's reviews.");
            var team = VerifiedTeam(service, assignment, manager);
            if (administrator)
                RequireRights(service, caller, parent, AccessRights.WriteAccess | AccessRights.ShareAccess | AccessRights.AssignAccess);
            else RequireReadOnly(service, caller, parent);
            return (owner, assignment, manager, team, administrator);
        }

        private static Entity ReviewFields(ParameterCollection input, string operation, bool administrator)
        {
            var row = new Entity(ReviewInput.Table);
            if (operation == ReviewInput.CompleteAction)
            {
                row[ReviewInput.Status] = new OptionSetValue(ReviewInput.CompleteChoice);
                row[ReviewInput.Completed] = ReviewDate(input, "CompletedOn");
                row[ReviewInput.Next] = ReviewDate(input, "NextReviewOn");
                if (input.TryGetValue("Outcome", out var value) && value != null)
                    row[ReviewInput.Outcome] = value is int choice ? new OptionSetValue(choice) : throw Refuse("Invalid review outcome.");
                else row[ReviewInput.Outcome] = null;
                ReviewInput.ValidateCompletion(row, MilestoneInput.UkToday());
                return row;
            }
            row[ReviewInput.Scheduled] = ReviewDate(input, "ScheduledOn");
            if (operation != ReviewInput.RescheduleAction)
            {
                row[ReviewInput.Title] = OptionalReviewText(input, "Title");
                var reviewer = OptionalReviewText(input, "Reviewer");
                if (!administrator && reviewer != null) throw Refuse("Reviewer attribution is resolved by the server.");
                if (administrator) row[ReviewInput.Reviewer] = reviewer;
            }
            ReviewInput.ValidateSchedule(row, administrator && operation != ReviewInput.RescheduleAction);
            if (operation == ReviewInput.ScheduleAction && !administrator)
            {
                var title = row.GetAttributeValue<string>(ReviewInput.Title);
                if (string.IsNullOrWhiteSpace(title) || title!.Length > 200) throw Refuse("Enter a valid review title.");
            }
            return row;
        }

        private static string? OptionalReviewText(ParameterCollection input, string name) =>
            input.TryGetValue(name, out var value) && value != null
                ? value is string text ? (string.IsNullOrWhiteSpace(text) ? null : text.Trim()) : throw Refuse("Invalid review text.")
                : null;

        private static DateTime? ReviewDate(ParameterCollection input, string name) =>
            input.TryGetValue(name, out var value) && value != null
                ? value is DateTime date ? date : throw Refuse("Invalid review calendar date.")
                : (DateTime?)null;
    }
}
