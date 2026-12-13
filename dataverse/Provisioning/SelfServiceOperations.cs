using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.Serialization.Json;
using System.Text;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using static Apsi.Dataverse.SelfServiceInput;

namespace Apsi.Dataverse
{
    public sealed partial class ProvisioningPlugin
    {
        internal static void RunSelfService(IPluginExecutionContext context, IOrganizationService service, IOrganizationService reader)
        {
            EnsureEnabled(service, context.InitiatingUserId, false);
            switch (context.MessageName)
            {
                case GetPreferences:
                case SavePreferences:
                    RunPreferences(context, service);
                    break;
                case Queue:
                    ReadSubmissionQueue(context, service, reader);
                    break;
                case Decide:
                    DecideSubmission(context, service, reader);
                    break;
                case Save:
                    SaveSubmission(context, service, reader);
                    break;
                case Profile:
                    SavePreferredName(context, service, reader);
                    break;
                default:
                    throw Refuse("Unsupported self-service operation.");
            }
        }

        private static Entity? OwnProfile(IOrganizationService service, Guid caller)
        {
            var profile = UniqueRow(service, Apprentice, "shaunar_dataverseuser", caller,
                new ColumnSet("shaunar_dataverseuser", "ownerid", "statecode", "versionnumber"));
            if (profile != null) RequireProfileOwner(profile, caller);
            return profile;
        }

        private static Entity? UniqueRow(IOrganizationService service, string table, string field, object key, ColumnSet columns)
        {
            var query = new QueryExpression(table) { ColumnSet = columns, TopCount = 2 };
            query.Criteria.AddCondition(field, ConditionOperator.Equal, key);
            var rows = service.RetrieveMultiple(query).Entities;
            if (rows.Count > 1) throw Refuse("The expected unique row is ambiguous.");
            return rows.SingleOrDefault();
        }

        private static void RequireProfileOwner(Entity row, Guid owner)
        {
            if (!HasOwner(row, owner) || !References(row, "shaunar_dataverseuser", "systemuser", owner) || !Active(row))
                throw Refuse("The active linked apprentice profile could not be verified.");
        }

        private static bool Active(Entity row) => row.GetAttributeValue<OptionSetValue>("statecode")?.Value == 0;

        private static bool References(Entity row, string field, string table, Guid id)
        {
            var reference = row.GetAttributeValue<EntityReference>(field);
            return reference?.LogicalName == table && reference.Id == id;
        }

        private static bool HasOwner(Entity row, Guid owner) => owner != Guid.Empty && References(row, "ownerid", "systemuser", owner);

        private static string RequireVersion(Entity row) => !string.IsNullOrWhiteSpace(row.RowVersion)
            ? row.RowVersion! : throw Refuse("The required Dataverse row version was unavailable.");

        private static void CheckVersion(Entity row, string? expected)
        {
            if (RequireVersion(row) != expected) throw Refuse("The record changed. Refresh it and try again.");
        }

        private static string RequestId(IPluginExecutionContext context) => RequiredGuid(context.InputParameters, "RequestId").ToString("D");

        private static Guid? Replay(IOrganizationService service, IPluginExecutionContext context, string request, string fingerprint)
        {
            var stored = FindOne(service, Receipt, "shaunar_requestid", request);
            if (stored == null) return null;
            if (!References(stored, "shaunar_initiator", "systemuser", context.InitiatingUserId) ||
                stored.GetAttributeValue<string>("shaunar_operation") != context.MessageName ||
                stored.GetAttributeValue<string>("shaunar_payloadhash") != fingerprint ||
                !Guid.TryParse(stored.GetAttributeValue<string>("shaunar_resultrecordid"), out var result) || result == Guid.Empty)
                throw Refuse("The request ID was used with different inputs.");
            return result;
        }

        private static void ConfirmSelfService(IPluginExecutionContext context, string request, Guid record)
        {
            context.OutputParameters["RequestId"] = Guid.Parse(request);
            context.OutputParameters["RecordId"] = record;
            context.OutputParameters["Verified"] = true;
        }

        private static void SavePreferredName(IPluginExecutionContext context, IOrganizationService service, IOrganizationService reader)
        {
            var caller = context.InitiatingUserId;
            var profile = OwnProfile(service, caller) ?? throw Refuse("An active linked apprentice is required.");
            reader.Retrieve(Apprentice, profile.Id, new ColumnSet(false));
            var input = context.InputParameters;
            var request = RequestId(context);
            var revision = Text(input, "ExpectedRowVersion", 128, true);
            var patch = new Entity(Apprentice, profile.Id) { [PreferredName] = Text(input, "PreferredName", 80, true) };
            var fingerprint = Fingerprint(context.MessageName, profile.Id, revision!, null, patch);
            if (Replay(service, context, request, fingerprint) is Guid replay)
            {
                if (replay != profile.Id) throw Refuse("The recorded profile result could not be verified.");
                ConfirmSelfService(context, request, replay);
                return;
            }
            CheckVersion(profile, revision);
            ConditionalUpdate(service, profile, patch);
            var saved = service.Retrieve(Apprentice, profile.Id, new ColumnSet(PreferredName, "ownerid", "shaunar_dataverseuser", "statecode"));
            RequireProfileOwner(saved, caller);
            if (!MatchesFields(patch, saved, patch.Attributes.Keys)) throw Refuse("The profile write could not be verified.");
            RecordReceipt(service, context, request, fingerprint, profile.Id);
            ConfirmSelfService(context, request, profile.Id);
        }

        private static ColumnSet SubmissionColumns() => new ColumnSet(SubmissionFields.Concat(
            new[] { Slot, TargetVersion, "ownerid", "statecode", "versionnumber" }).ToArray());

        private static ColumnSet TargetColumns(int kind)
        {
            var fields = kind switch
            {
                Milestone => new[] { "shaunar_completedon" },
                SelfServiceInput.Certification => new[] { CertificationInput.Status, CertificationInput.AchievedOn, CertificationInput.ExpiresOn },
                Skill => new[] { SkillInput.Stage, SkillInput.StageUpdatedOn },
                Academic => new[] { "shaunar_submittedon" },
                _ => Array.Empty<string>(),
            };
            return new ColumnSet(fields.Concat(new[] { Apprentice, "ownerid", "statecode", "versionnumber" }).ToArray());
        }

        private static void RequireTarget(Entity target, Guid owner, Guid parent)
        {
            if (!Active(target) || !HasOwner(target, owner) || !References(target, Apprentice, Apprentice, parent))
                throw Refuse("The active target or its apprentice ownership could not be verified.");
        }

        private static string OpenSlot(int kind, Guid target) => "open:" + kind.ToString(CultureInfo.InvariantCulture) + ":" + target.ToString("D");

        private static void SaveSubmission(IPluginExecutionContext context, IOrganizationService service, IOrganizationService reader)
        {
            var caller = context.InitiatingUserId;
            var profile = OwnProfile(service, caller) ?? throw Refuse("An active linked apprentice is required.");
            var input = context.InputParameters;
            var kind = Required<int>(input, "SubmissionType");
            if (!Targets.TryGetValue(kind, out var domain)) throw Refuse("Unknown contribution type.");
            var targetId = RequiredGuid(input, "TargetId");
            var id = OptionalGuid(input, "SubmissionId");
            var revision = Text(input, "ExpectedRowVersion", 128);
            if (id.HasValue != (revision != null)) throw Refuse("An amendment requires the submission revision.");
            var submit = Required<bool>(input, "Submit");
            var request = RequestId(context);
            var target = reader.Retrieve(domain.Table, targetId, TargetColumns(kind));
            RequireTarget(target, caller, profile.Id);
            var patch = Contribution(input, kind, submit, SelfServiceToday());
            patch[Kind] = new OptionSetValue(kind);
            patch[State] = new OptionSetValue(submit ? Submitted : Draft);
            patch[domain.Lookup] = target.ToEntityReference();
            var fingerprint = Fingerprint(context.MessageName, profile.Id, revision ?? "", id, patch);
            if (Replay(service, context, request, fingerprint) is Guid replay)
            {
                GetOwnedSubmission(service, replay, caller, profile.Id);
                ConfirmSelfService(context, request, replay);
                return;
            }

            EnsureEligibleTarget(kind, target);
            var currentTargetVersion = RequireVersion(target);
            var slot = OpenSlot(kind, targetId);
            var current = id.HasValue ? GetOwnedSubmission(service, id.Value, caller, profile.Id) : null;
            if (current != null)
            {
                CheckVersion(current, revision);
                if (!References(current, domain.Lookup, domain.Table, targetId) ||
                    current.GetAttributeValue<OptionSetValue>(Kind)?.Value != kind ||
                    current.GetAttributeValue<string>(Slot) != slot ||
                    !(current.GetAttributeValue<OptionSetValue>(State)?.Value is Draft or Returned))
                    throw Refuse("Only a current draft or returned submission can be amended.");
                patch.Id = current.Id;
                patch.Attributes.Remove(Kind);
                patch.Attributes.Remove(domain.Lookup);
            }
            else
            {
                if (UniqueRow(service, Submission, Slot, slot, new ColumnSet(false)) != null)
                    throw Refuse("This target already has an open submission.");
                patch[Slot] = slot;
                patch["shaunar_name"] = Guid.NewGuid().ToString("D");
                patch[Apprentice] = profile.ToEntityReference();
                patch["ownerid"] = new EntityReference("systemuser", caller);
            }
            patch[TargetVersion] = currentTargetVersion;
            if (submit) patch["shaunar_submittedutc"] = DateTime.UtcNow;

            Guid savedId;
            if (current == null) savedId = service.Create(patch);
            else
            {
                ConditionalUpdate(service, current, patch);
                savedId = current.Id;
            }
            var saved = GetOwnedSubmission(service, savedId, caller, profile.Id);
            if (!References(saved, domain.Lookup, domain.Table, targetId) ||
                saved.GetAttributeValue<string>(Slot) != slot || saved.GetAttributeValue<string>(TargetVersion) != currentTargetVersion ||
                !MatchesFields(patch, saved, PayloadFields.Concat(new[] { State })))
                throw Refuse("The saved contribution could not be verified.");
            if (submit) AddSubmissionEvent(service, request, savedId, caller, caller, Submitted, patch, PayloadFields);
            RecordReceipt(service, context, request, fingerprint, savedId);
            ConfirmSelfService(context, request, savedId);
        }

        private static Entity GetOwnedSubmission(IOrganizationService service, Guid id, Guid owner, Guid parent)
        {
            var row = service.Retrieve(Submission, id, SubmissionColumns());
            RequireTarget(row, owner, parent);
            return row;
        }

        private static void EnsureEligibleTarget(int kind, Entity target)
        {
            if (kind == Milestone && target.GetAttributeValue<DateTime?>("shaunar_completedon").HasValue)
                throw Refuse("A verified completion date is already recorded.");
            if (kind == SelfServiceInput.Certification && !(target.GetAttributeValue<OptionSetValue>(CertificationInput.Status)?.Value
                is CertificationInput.Planned or CertificationInput.InProgress))
                throw Refuse("The certificate is not an eligible achievement target.");
        }

        private static (Guid Owner, Entity Assignment, bool Administrator) ReviewAuthority(
            IOrganizationService service, IOrganizationService reader, Guid caller, Guid parentId, int? kind)
        {
            var profile = reader.Retrieve(Apprentice, parentId, new ColumnSet("ownerid", "shaunar_dataverseuser", "statecode"));
            var owner = profile.GetAttributeValue<EntityReference>("ownerid")?.Id ?? Guid.Empty;
            RequireProfileOwner(profile, owner);
            var assignment = FindOne(service, Assignment, Apprentice, parentId) ?? throw Refuse("The verified assignment is unavailable.");
            var manager = assignment.GetAttributeValue<EntityReference>(Manager)?.Id;
            var admin = HasGlobalPrivileges(service, caller,
                new[] { "prvWriteshaunar_Apprentice", "prvAssignshaunar_Apprentice", "prvShareshaunar_Apprentice" });
            if (!CanReview(caller, owner, manager, admin, kind ?? Reflection)) throw Refuse("This caller cannot review the contribution.");
            if (admin) RequireRights(service, caller, profile.ToEntityReference(), AccessRights.WriteAccess | AccessRights.ShareAccess | AccessRights.AssignAccess);
            else
            {
                EnsureEnabled(service, caller, true);
                RequireReadOnly(service, caller, profile.ToEntityReference());
            }
            VerifiedTeam(service, assignment, manager);
            return (owner, assignment, admin);
        }

        private static void DecideSubmission(IPluginExecutionContext context, IOrganizationService service, IOrganizationService reader)
        {
            var caller = context.InitiatingUserId;
            var input = context.InputParameters;
            var request = RequestId(context);
            var id = RequiredGuid(input, "SubmissionId");
            var expectedAssignment = RequiredGuid(input, "ExpectedAssignmentGeneration").ToString("D");
            var revision = Text(input, "ExpectedRowVersion", 128, true);
            var decision = Required<int>(input, "Decision");
            var feedback = Text(input, "Feedback", 2000, decision == Returned || decision == Rejected);
            var row = service.Retrieve(Submission, id, SubmissionColumns());
            var parent = row.GetAttributeValue<EntityReference>(Apprentice);
            var kind = row.GetAttributeValue<OptionSetValue>(Kind)?.Value ?? -1;
            if (parent?.LogicalName != Apprentice || !Targets.TryGetValue(kind, out var domain))
                throw Refuse("The contribution target is unavailable.");

            var authority = ReviewAuthority(service, reader, caller, parent.Id, kind);
            RequireTarget(row, authority.Owner, parent.Id);
            var targetReference = row.GetAttributeValue<EntityReference>(domain.Lookup);
            if (targetReference?.LogicalName != domain.Table ||
                Targets.Values.Any(item => item.Lookup != domain.Lookup && row.GetAttributeValue<EntityReference>(item.Lookup) != null))
                throw Refuse("The contribution target could not be verified.");
            var target = reader.Retrieve(domain.Table, targetReference.Id, TargetColumns(kind));
            RequireTarget(target, authority.Owner, parent.Id);
            if (authority.Administrator && kind != Reflection)
                RequireRights(service, caller, target.ToEntityReference(), AccessRights.WriteAccess);
            else
                RequireRights(service, caller, target.ToEntityReference(), AccessRights.ReadAccess);

            var patch = new Entity(Submission, id) { [State] = new OptionSetValue(decision), [Feedback] = feedback };
            var fingerprint = Fingerprint(context.MessageName, id, revision + ":" + expectedAssignment, null, patch);
            if (Replay(service, context, request, fingerprint) is Guid replay)
            {
                if (replay != id) throw Refuse("The recorded decision could not be verified.");
                ConfirmSelfService(context, request, replay);
                return;
            }

            CheckVersion(row, revision);
            if (authority.Assignment.GetAttributeValue<string>(Generation) != expectedAssignment ||
                !CanDecide(row.GetAttributeValue<OptionSetValue>(State)?.Value ?? -1, decision) ||
                row.GetAttributeValue<string>(Slot) != OpenSlot(kind, target.Id))
                throw Refuse("The contribution or assignment changed. Refresh the review queue.");
            ConditionalUpdate(service, authority.Assignment, new Entity(Assignment, authority.Assignment.Id)
            {
                ["shaunar_coordinationtoken"] = Guid.NewGuid().ToString("D"),
            });

            if (decision == Approved)
            {
                CheckVersion(target, row.GetAttributeValue<string>(TargetVersion));
                EnsureEligibleTarget(kind, target);
                ApplyApprovedContribution(service, kind, target, row, authority.Owner, parent.Id);
            }

            if (decision == Approved || decision == Rejected) patch[Slot] = "closed:" + id.ToString("D");
            patch["shaunar_decidedutc"] = DateTime.UtcNow;
            patch["shaunar_decidedby"] = new EntityReference("systemuser", caller);
            ConditionalUpdate(service, row, patch);
            var saved = GetOwnedSubmission(service, id, authority.Owner, parent.Id);
            if (!MatchesFields(patch, saved, patch.Attributes.Keys.Where(field => field != "shaunar_decidedutc" && field != "shaunar_decidedby")))
                throw Refuse("The saved decision could not be verified.");
            AddSubmissionEvent(service, request, id, caller, authority.Owner, decision, patch, new[] { Feedback });
            RecordReceipt(service, context, request, fingerprint, id);
            ConfirmSelfService(context, request, id);
        }

        private static void ApplyApprovedContribution(IOrganizationService service, int kind, Entity target, Entity submission, Guid owner, Guid parent)
        {
            var patch = new Entity(target.LogicalName, target.Id);
            var reported = submission.GetAttributeValue<DateTime?>(ReportedOn);
            var today = SelfServiceToday();
            if (reported.HasValue && (reported.Value.TimeOfDay != TimeSpan.Zero || reported.Value.Year < 1753 || reported.Value > today))
                throw Refuse("The stored contribution date is invalid.");
            switch (kind)
            {
                case Academic:
                    patch["shaunar_submittedon"] = reported ?? throw Refuse("The submission date is missing.");
                    break;
                case Milestone when reported.HasValue:
                    patch["shaunar_completedon"] = reported.Value;
                    break;
                case SelfServiceInput.Certification:
                    patch[CertificationInput.AchievedOn] = reported ?? throw Refuse("The achievement date is missing.");
                    if (target.GetAttributeValue<DateTime?>(CertificationInput.ExpiresOn) < reported)
                        throw Refuse("The recorded expiry precedes the reported achievement.");
                    patch[CertificationInput.Status] = new OptionSetValue(CertificationInput.Achieved);
                    break;
                case Skill:
                    patch[SkillInput.Stage] = new OptionSetValue(587780002);
                    patch[SkillInput.StageUpdatedOn] = SkillInput.UpdatedOn(patch, target, today);
                    break;
            }
            if (patch.Attributes.Count == 0) return;

            ConditionalUpdate(service, target, patch);
            var saved = service.Retrieve(target.LogicalName, target.Id, TargetColumns(kind));
            RequireTarget(saved, owner, parent);
            if (!MatchesFields(patch, saved, patch.Attributes.Keys)) throw Refuse("The approved record update could not be verified.");
        }

        private static void AddSubmissionEvent(IOrganizationService service, string request, Guid id, Guid actor, Guid owner,
            int eventType, Entity source, IEnumerable<string> fields)
        {
            var snapshot = fields.ToDictionary(field => field, field => source.GetAttributeValue<object>(field) is DateTime date
                ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : source.GetAttributeValue<string>(field));
            snapshot["schemaVersion"] = "1";
            using var stream = new MemoryStream();
            new DataContractJsonSerializer(typeof(Dictionary<string, string>), new DataContractJsonSerializerSettings
            {
                UseSimpleDictionaryFormat = true,
            }).WriteObject(stream, snapshot);
            var json = Encoding.UTF8.GetString(stream.ToArray());
            if (json.Length > 65536) throw Refuse("The contribution history exceeds the permitted size.");
            service.Create(new Entity(History)
            {
                ["shaunar_eventkey"] = request,
                ["shaunar_submission"] = new EntityReference(Submission, id),
                ["shaunar_actor"] = new EntityReference("systemuser", actor),
                ["shaunar_eventtype"] = new OptionSetValue(eventType),
                ["shaunar_snapshot"] = json,
                ["ownerid"] = new EntityReference("systemuser", owner),
            });
        }

        private static DateTime SelfServiceToday() => MilestoneInput.UkToday();

        private static void ReadSubmissionQueue(IPluginExecutionContext context, IOrganizationService service, IOrganizationService reader)
        {
            var caller = context.InitiatingUserId;
            var parent = RequiredGuid(context.InputParameters, "ApprenticeId");
            var page = context.InputParameters.Contains("Page") ? Required<int>(context.InputParameters, "Page") : 1;
            if (page < 1 || page > 100) throw Refuse("The review page is outside the permitted range.");
            var authority = ReviewAuthority(service, reader, caller, parent, null);
            var revision = authority.Assignment.GetAttributeValue<string>(Generation);
            if (!Guid.TryParse(revision, out var generation) || generation == Guid.Empty) throw Refuse("The assignment revision is unavailable.");

            var query = new QueryExpression(Submission)
            {
                ColumnSet = new ColumnSet(SubmissionFields.Concat(new[] { "versionnumber" }).ToArray()),
                PageInfo = new PagingInfo { Count = 50, PageNumber = page },
            };
            query.Criteria.AddCondition(Apprentice, ConditionOperator.Equal, parent);
            query.Criteria.AddCondition("ownerid", ConditionOperator.Equal, authority.Owner);
            query.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
            query.Criteria.AddCondition(State, ConditionOperator.In, Submitted, UnderReview);
            if (!authority.Administrator) query.Criteria.AddCondition(Kind, ConditionOperator.In, Milestone, Skill, Reflection);
            query.AddOrder("shaunar_submittedutc", OrderType.Descending);
            query.AddOrder("shaunar_selfservicesubmissionid", OrderType.Ascending);
            var rows = service.RetrieveMultiple(query);
            var current = ReviewAuthority(service, reader, caller, parent, null);
            if (current.Owner != authority.Owner || current.Administrator != authority.Administrator ||
                current.Assignment.GetAttributeValue<string>(Generation) != revision)
                throw Refuse("The reviewer assignment changed. Reload the queue.");
            var result = new EntityCollection(rows.Entities.ToList()) { MoreRecords = rows.MoreRecords };
            context.OutputParameters["Submissions"] = result;
            context.OutputParameters["MoreRecords"] = rows.MoreRecords;
            context.OutputParameters["AssignmentGeneration"] = generation;
        }
    }
}
