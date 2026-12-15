using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Query;

namespace Apsi.Dataverse
{
    public sealed partial class ProvisioningPlugin : IPlugin
    {
        private const string Apprentice = "shaunar_apprentice";
        private const string Assignment = "shaunar_managerassignment";
        private const string Receipt = "shaunar_provisioningrequest";
        private const string Generation = "shaunar_assignmentgeneration";
        private const string Manager = "shaunar_primarymanager";
        private const string Team = "shaunar_accessteam";
        private const string CreateAssessment = "shaunar_CreateAcademicAssessment";
        internal const string CreateMilestone = "shaunar_CreateMilestone";
        internal const string UpdateMilestone = "shaunar_UpdateMilestone";
        internal const string CreateCertification = "shaunar_CreateCertification";
        internal const string UpdateCertification = "shaunar_UpdateCertification";
        internal const string CreateSkill = "shaunar_CreateSkill";
        internal const string UpdateSkill = "shaunar_UpdateSkill";
        internal const string AssignSkill = "shaunar_AssignApprenticeSkill";
        internal const string UpdateApprenticeSkill = "shaunar_UpdateApprenticeSkill";
        private enum ChildKind { Academic, Milestone, Certification, Skill }

        private const string ChangeAssignment = "shaunar_ChangeManagerAssignment";
        private const string UpdateAssessment = "shaunar_UpdateAcademicAssessment";

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context))
                throw Refuse("The Dataverse execution context is unavailable.");
            if (context.MessageName == ReadAssignments)
            {
                if (!(provider.GetService(typeof(IOrganizationServiceFactory)) is IOrganizationServiceFactory readFactory))
                    throw Refuse("The Dataverse caller service is unavailable.");
                ReadAssignmentScope(context, readFactory);
                return;
            }
            if (context.Mode != 0 || !context.IsInTransaction || context.UserId != context.InitiatingUserId)
                throw Refuse("The operation requires the initiating caller and a synchronous Dataverse transaction.");

            if (!(provider.GetService(typeof(IOrganizationServiceFactory)) is IOrganizationServiceFactory factory))
                throw Refuse("The Dataverse caller service is unavailable.");
            var service = factory.CreateOrganizationService(context.InitiatingUserId);
            var input = context.InputParameters;
            if (context.MessageName == CreateSkill || context.MessageName == UpdateSkill)
            {
                SaveCatalogueSkill(context, service);
                return;
            }
            var updateKind = context.MessageName switch
            {
                UpdateAssessment => (ChildKind?)ChildKind.Academic,
                UpdateMilestone => ChildKind.Milestone,
                UpdateCertification => ChildKind.Certification,
                UpdateApprenticeSkill => ChildKind.Skill,
                _ => null,
            };
            if (updateKind.HasValue)
            {
                UpdateChild(context, service, updateKind.Value);
                return;
            }
            var createKind = context.MessageName switch
            {
                CreateAssessment => (ChildKind?)ChildKind.Academic,
                CreateMilestone => ChildKind.Milestone,
                CreateCertification => ChildKind.Certification,
                AssignSkill => ChildKind.Skill,
                _ => null,
            };
            if (!createKind.HasValue && context.MessageName != ChangeAssignment) throw Refuse("Unsupported provisioning operation.");

            var apprentice = new EntityReference(Apprentice, RequiredGuid(input, "ApprenticeId"));
            var requestId = RequiredGuid(input, "RequestId").ToString("D");
            var generation = RequiredGuid(input, "ExpectedAssignmentGeneration").ToString("D");
            var profile = service.Retrieve(Apprentice, apprentice.Id, new ColumnSet("ownerid", "shaunar_dataverseuser", "statecode"));
            var owner = profile.GetAttributeValue<EntityReference>("ownerid");
            var linkedUser = profile.GetAttributeValue<EntityReference>("shaunar_dataverseuser");
            if (owner?.LogicalName != "systemuser" || linkedUser == null || linkedUser.Id != owner.Id ||
                profile.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0)
                throw Refuse("The active apprentice and linked owner could not be verified.");
            RequireRights(service, context.InitiatingUserId, apprentice,
                AccessRights.WriteAccess | AccessRights.ShareAccess | AccessRights.AssignAccess);
            EnsureEnabled(service, owner.Id, false);
            var requestedManager = createKind.HasValue ? null : OptionalGuid(input, "ManagerId");
            var childInput = createKind.HasValue ? ReadChild(input, createKind.Value) : null;
            if (createKind == ChildKind.Skill)
                childInput![SkillInput.Skill] = new EntityReference(SkillInput.Catalogue, RequiredGuid(input, "SkillId"));
            var hash = Fingerprint(context.MessageName, apprentice.Id, generation, requestedManager, childInput);
            var replay = FindOne(service, Receipt, "shaunar_requestid", requestId);
            if (replay != null)
            {
                if (replay.GetAttributeValue<EntityReference>("shaunar_initiator")?.Id != context.InitiatingUserId ||
                    replay.GetAttributeValue<string>("shaunar_operation") != context.MessageName ||
                    replay.GetAttributeValue<string>("shaunar_payloadhash") != hash)
                    throw Refuse("The request ID was already used with different inputs.");
                var resultId = Guid.Parse(replay.GetAttributeValue<string>("shaunar_resultrecordid"));
                service.Retrieve(childInput?.LogicalName ?? Assignment, resultId, new ColumnSet(false));
                Confirm(context, requestId, resultId, apprentice.Id, requestedManager);
                return;
            }

            var assignment = FindOne(service, Assignment, Apprentice, apprentice.Id)
                ?? throw Refuse("No authoritative assignment has been provisioned for this apprentice.");
            var currentManager = assignment.GetAttributeValue<EntityReference>(Manager)?.Id;
            var team = VerifiedTeam(service, assignment, currentManager);
            if (assignment.GetAttributeValue<string>(Generation) != generation)
                throw Refuse("The assignment has changed. Reload and try again.");

            // Both create and reassignment update the same row version before mutating access.
            ConditionalUpdate(service, assignment, new Entity(Assignment, assignment.Id)
            {
                ["shaunar_coordinationtoken"] = Guid.NewGuid().ToString("D"),
            });

            Guid savedId;
            if (childInput != null)
            {
                if (!currentManager.HasValue || currentManager.Value == owner.Id)
                    throw Refuse("Assign an eligible manager other than the apprentice before creating a protected record.");
                EnsureEnabled(service, currentManager.Value, true);
                if (createKind == ChildKind.Academic) EnsureUniqueAssessment(service, apprentice.Id, childInput);
                if (createKind == ChildKind.Certification) CertificationInput.ValidateAchievement(childInput, null);
                if (createKind == ChildKind.Skill) PrepareSkillAssignment(service, apprentice.Id, childInput);
                childInput[Apprentice] = apprentice;
                childInput["ownerid"] = owner;
                savedId = service.Create(childInput);
                var child = new EntityReference(childInput.LogicalName, savedId);
                var fieldsToVerify = createKind switch
                {
                    ChildKind.Certification => CertificationInput.Parameters.Values.AsEnumerable(),
                    ChildKind.Skill => new[] { SkillInput.Skill, SkillInput.Label, SkillInput.Stage, SkillInput.StageUpdatedOn },
                    _ => Enumerable.Empty<string>(),
                };
                var returnedFields = fieldsToVerify.Concat(new[] { Apprentice, "ownerid" }).ToArray();
                var saved = service.Retrieve(child.LogicalName, savedId, new ColumnSet(returnedFields));
                if (saved.GetAttributeValue<EntityReference>(Apprentice)?.Id != apprentice.Id ||
                    saved.GetAttributeValue<EntityReference>("ownerid")?.Id != owner.Id)
                    throw Refuse("The created record owner or relationship could not be verified.");
                if (!MatchesFields(childInput, saved, fieldsToVerify))
                    throw Refuse("The created record fields could not be verified.");
                service.Execute(new GrantAccessRequest
                {
                    Target = child,
                    PrincipalAccess = new PrincipalAccess { Principal = team, AccessMask = AccessRights.ReadAccess },
                });
                VerifyManagedShare(service, child, team.Id, newlyCreated: true);
                VerifyMembership(service, team.Id, currentManager);
                RequireReadOnly(service, currentManager.Value, child);
            }
            else
            {
                if (requestedManager == currentManager) throw Refuse("The requested assignment is already current.");
                if (requestedManager.HasValue)
                {
                    if (requestedManager.Value == owner.Id) throw Refuse("Select an eligible manager other than the apprentice.");
                    EnsureEnabled(service, requestedManager.Value, true);
                }
                var targets = ProtectedRecords(service, apprentice).ToArray();
                foreach (var target in targets) VerifyManagedShare(service, target, team.Id);
                if (currentManager.HasValue)
                    service.Execute(new RemoveMembersTeamRequest { TeamId = team.Id, MemberIds = new[] { currentManager.Value } });
                if (requestedManager.HasValue)
                    service.Execute(new AddMembersTeamRequest { TeamId = team.Id, MemberIds = new[] { requestedManager.Value } });
                VerifyMembership(service, team.Id, requestedManager);
                if (requestedManager.HasValue)
                    foreach (var target in targets) RequireReadOnly(service, requestedManager.Value, target);
                service.Update(new Entity(Assignment, assignment.Id)
                {
                    [Manager] = requestedManager.HasValue ? new EntityReference("systemuser", requestedManager.Value) : null,
                    [Generation] = Guid.NewGuid().ToString("D"),
                });
                savedId = assignment.Id;
            }

            RecordReceipt(service, context, requestId, hash, savedId);
            Confirm(context, requestId, savedId, apprentice.Id, requestedManager);
        }

        private static void UpdateChild(IPluginExecutionContext context, IOrganizationService service, ChildKind kind)
        {
            var (table, idParameter, fields) = ChildDefinition(kind);
            var id = RequiredGuid(context.InputParameters, idParameter);
            var target = new EntityReference(table, id);
            RequireRights(service, context.InitiatingUserId, target, AccessRights.WriteAccess);
            var columns = fields.Values.Concat(new[] { Apprentice, "ownerid", "statecode", "versionnumber" })
                .Concat(kind == ChildKind.Skill ? new[] { SkillInput.Skill, SkillInput.StageUpdatedOn, SkillInput.Label } : Array.Empty<string>())
                .ToArray();
            var current = service.Retrieve(target.LogicalName, id, new ColumnSet(columns));
            var expected = context.InputParameters.TryGetValue("ExpectedRowVersion", out var raw) ? raw as string : null;
            if (string.IsNullOrEmpty(expected) || current.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0)
                throw Refuse("The record changed or is inactive. Reload before editing.");
            var parent = current.GetAttributeValue<EntityReference>(Apprentice) ?? throw Refuse("The apprentice relationship is missing.");
            var apprentice = service.Retrieve(Apprentice, parent.Id, new ColumnSet("ownerid", "shaunar_dataverseuser"));
            var owner = apprentice.GetAttributeValue<EntityReference>("shaunar_dataverseuser");
            if (owner == null || apprentice.GetAttributeValue<EntityReference>("ownerid")?.Id != owner.Id ||
                current.GetAttributeValue<EntityReference>("ownerid")?.Id != owner.Id)
                throw Refuse("The record owner could not be verified.");
            RequireRights(service, context.InitiatingUserId, parent,
                AccessRights.WriteAccess | AccessRights.ShareAccess | AccessRights.AssignAccess);
            var update = ReadChild(context.InputParameters, kind);
            update.Id = id;
            var requestId = kind == ChildKind.Academic ? null : RequiredGuid(context.InputParameters, "RequestId").ToString("D");
            var hash = Fingerprint(context.MessageName, id, expected!, null, update);
            if (requestId != null)
            {
                var replay = FindOne(service, Receipt, "shaunar_requestid", requestId);
                if (replay != null)
                {
                    if (replay.GetAttributeValue<EntityReference>("shaunar_initiator")?.Id != context.InitiatingUserId ||
                        replay.GetAttributeValue<string>("shaunar_operation") != context.MessageName ||
                        replay.GetAttributeValue<string>("shaunar_payloadhash") != hash ||
                        replay.GetAttributeValue<string>("shaunar_resultrecordid") != id.ToString("D"))
                        throw Refuse("The request ID was already used with different inputs.");
                    Confirm(context, requestId, id, parent.Id, null);
                    return;
                }
            }
            if (current.RowVersion != expected) throw Refuse("The record changed. Reload before editing.");
            var assignment = FindOne(service, Assignment, Apprentice, parent.Id)
                ?? throw Refuse("The apprentice has no authoritative assignment record.");
            ConditionalUpdate(service, assignment, new Entity(Assignment, assignment.Id)
            {
                ["shaunar_coordinationtoken"] = Guid.NewGuid().ToString("D"),
            });
            if (kind == ChildKind.Academic && AcademicInput.Identity(update) != AcademicInput.Identity(current))
                EnsureUniqueAssessment(service, parent.Id, update);
            EntityReference? team = null;
            Guid? manager = null;
            PrincipalAccess[]? previousShares = null;
            if (kind == ChildKind.Certification) CertificationInput.ValidateAchievement(update, current);
            if (kind == ChildKind.Skill) update[SkillInput.StageUpdatedOn] = SkillInput.UpdatedOn(update, current, MilestoneInput.UkToday());
            if (kind == ChildKind.Certification || kind == ChildKind.Skill)
            {
                manager = assignment.GetAttributeValue<EntityReference>(Manager)?.Id;
                team = VerifiedTeam(service, assignment, manager);
                previousShares = VerifyManagedShare(service, target, team.Id);
            }
            ConditionalUpdate(service, current, update);
            var saved = service.Retrieve(target.LogicalName, id, new ColumnSet(columns));
            if (saved.GetAttributeValue<EntityReference>(Apprentice)?.Id != parent.Id ||
                saved.GetAttributeValue<EntityReference>("ownerid")?.Id != owner.Id ||
                saved.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0 ||
                !MatchesFields(update, saved, update.Attributes.Keys) ||
                (kind == ChildKind.Skill && !MatchesFields(current, saved, new[] { SkillInput.Skill, SkillInput.Label })))
                throw Refuse("The saved record and owner could not be confirmed.");
            if (team != null)
            {
                var currentShares = VerifyManagedShare(service, target, team.Id);
                if (!SameShares(previousShares!, currentShares)) throw Refuse("Protected record shares changed during the update.");
                if (manager.HasValue) RequireReadOnly(service, manager.Value, target);
            }
            if (requestId != null)
            {
                RecordReceipt(service, context, requestId, hash, id);
                Confirm(context, requestId, id, parent.Id, null);
            }
            else
            {
                context.OutputParameters["RecordId"] = id;
                context.OutputParameters["Verified"] = true;
            }
        }

        private static bool SameShares(PrincipalAccess[] expected, PrincipalAccess[] actual) =>
            expected.Length == actual.Length && expected.All(previous =>
                actual.Any(current => current.Principal.LogicalName == previous.Principal.LogicalName &&
                    current.Principal.Id == previous.Principal.Id && current.AccessMask == previous.AccessMask));

        private static void RecordReceipt(IOrganizationService service, IPluginExecutionContext context, string requestId, string hash, Guid id)
        {
            service.Create(new Entity(Receipt)
            {
                ["shaunar_requestid"] = requestId,
                ["shaunar_initiator"] = new EntityReference("systemuser", context.InitiatingUserId),
                ["shaunar_operation"] = context.MessageName,
                ["shaunar_payloadhash"] = hash,
                ["shaunar_resultrecordid"] = id.ToString("D"),
            });
        }

        private static bool MatchesFields(Entity expected, Entity actual, IEnumerable<string> fields) =>
            fields.All(field => Equals(expected.Attributes.TryGetValue(field, out var input) ? input : null,
                actual.Attributes.TryGetValue(field, out var value) ? value : null));

        private static (string Table, string IdParameter, Dictionary<string, string> Fields) ChildDefinition(ChildKind kind) =>
            kind switch
            {
                ChildKind.Academic => (AcademicInput.Table, "AssessmentId", AcademicInput.Parameters),
                ChildKind.Milestone => (MilestoneInput.Table, "MilestoneId", MilestoneInput.Parameters),
                ChildKind.Certification => (CertificationInput.Table, "CertificationId", CertificationInput.Parameters),
                ChildKind.Skill => (SkillInput.Assignment, "ApprenticeSkillId", SkillInput.AssignmentParameters),
                _ => throw Refuse("Unsupported child table."),
            };

        private static Entity ReadChild(ParameterCollection input, ChildKind kind)
        {
            var (table, _, fields) = ChildDefinition(kind);
            var row = ReadFields(input, table, fields);
            switch (kind)
            {
                case ChildKind.Milestone:
                    if (row["shaunar_category"] is int category) row["shaunar_category"] = new OptionSetValue(category);
                    MilestoneInput.Validate(row, MilestoneInput.UkToday());
                    break;
                case ChildKind.Certification:
                    if (row[CertificationInput.Status] is int status) row[CertificationInput.Status] = new OptionSetValue(status);
                    CertificationInput.Validate(row, MilestoneInput.UkToday());
                    break;
                case ChildKind.Skill:
                    if (row[SkillInput.Stage] is int stage) row[SkillInput.Stage] = new OptionSetValue(stage);
                    SkillInput.ValidateStage(row);
                    break;
                default:
                    AcademicInput.Validate(row);
                    break;
            }
            return row;
        }

        private static Entity ReadFields(ParameterCollection input, string table, Dictionary<string, string> fields)
        {
            var row = new Entity(table);
            foreach (var pair in fields)
            {
                input.TryGetValue(pair.Key, out var value);
                row[pair.Value] = value is string text ? (string.IsNullOrWhiteSpace(text) ? null : text.Trim()) : value;
            }
            return row;
        }

        private static void PrepareSkillAssignment(IOrganizationService service, Guid apprenticeId, Entity row)
        {
            var skill = row.GetAttributeValue<EntityReference>(SkillInput.Skill);
            var catalogue = service.Retrieve(SkillInput.Catalogue, skill.Id, new ColumnSet(SkillInput.Name, "statecode"));
            var label = catalogue.GetAttributeValue<string>(SkillInput.Name);
            if (catalogue.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0 || string.IsNullOrWhiteSpace(label))
                throw Refuse("Choose an active catalogue skill.");

            var query = new QueryExpression(SkillInput.Assignment) { ColumnSet = new ColumnSet(false), TopCount = 1 };
            query.Criteria.AddCondition(Apprentice, ConditionOperator.Equal, apprenticeId);
            query.Criteria.AddCondition(SkillInput.Skill, ConditionOperator.Equal, skill.Id);
            if (service.RetrieveMultiple(query).Entities.Count != 0)
                throw Refuse("This skill is already assigned to the apprentice.");

            row[SkillInput.Label] = label;
            row[SkillInput.StageUpdatedOn] = SkillInput.UpdatedOn(row, null, MilestoneInput.UkToday());
        }

        private static void SaveCatalogueSkill(IPluginExecutionContext context, IOrganizationService service)
        {
            bool create = context.MessageName == CreateSkill;
            RequireCatalogueAdministrator(service, context.InitiatingUserId, create);
            var input = context.InputParameters;
            var requestId = RequiredGuid(input, "RequestId").ToString("D");
            var id = create ? Guid.Empty : RequiredGuid(input, "SkillId");
            var revision = input.TryGetValue("ExpectedRowVersion", out var value) ? value as string : null;
            if (!create && string.IsNullOrEmpty(revision)) throw Refuse("Reload the catalogue before editing.");
            var row = ReadFields(input, SkillInput.Catalogue, SkillInput.CatalogueParameters);
            if (row[SkillInput.Kind] is int kind) row[SkillInput.Kind] = new OptionSetValue(kind);
            SkillInput.ValidateCatalogue(row);
            var hash = Fingerprint(context.MessageName, id, revision ?? "", null, row);
            var replay = FindOne(service, Receipt, "shaunar_requestid", requestId);
            if (replay != null)
            {
                if (replay.GetAttributeValue<EntityReference>("shaunar_initiator")?.Id != context.InitiatingUserId ||
                    replay.GetAttributeValue<string>("shaunar_operation") != context.MessageName ||
                    replay.GetAttributeValue<string>("shaunar_payloadhash") != hash)
                    throw Refuse("The request ID was already used with different inputs.");
                var resultId = Guid.Parse(replay.GetAttributeValue<string>("shaunar_resultrecordid"));
                service.Retrieve(SkillInput.Catalogue, resultId, new ColumnSet(false));
                ConfirmCatalogue(context, requestId, resultId);
                return;
            }

            var fields = SkillInput.CatalogueParameters.Values;
            var columns = new ColumnSet(fields.Concat(new[] { "statecode", "versionnumber" }).ToArray());
            if (create)
            {
                if (FindOne(service, SkillInput.Catalogue, SkillInput.Reference, row.GetAttributeValue<string>(SkillInput.Reference)) != null)
                    throw Refuse("This catalogue reference is already in use.");
                id = service.Create(row);
            }
            else
            {
                var original = service.Retrieve(SkillInput.Catalogue, id, columns);
                if (original.RowVersion != revision || original.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0)
                    throw Refuse("The catalogue record changed or is inactive.");
                if (!string.Equals(original.GetAttributeValue<string>(SkillInput.Reference), row.GetAttributeValue<string>(SkillInput.Reference), StringComparison.Ordinal))
                    throw Refuse("Keep the original catalogue reference.");
                row.Id = id;
                ConditionalUpdate(service, original, row);
            }
            var saved = service.Retrieve(SkillInput.Catalogue, id, columns);
            if (saved.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0 || !MatchesFields(row, saved, fields))
                throw Refuse("The catalogue skill could not be verified.");
            RecordReceipt(service, context, requestId, hash, id);
            ConfirmCatalogue(context, requestId, id);
        }

        private static void RequireCatalogueAdministrator(IOrganizationService service, Guid caller, bool create)
        {
            var names = new[] { "prvWriteshaunar_Apprentice", "prvAssignshaunar_Apprentice", "prvShareshaunar_Apprentice",
                create ? "prvCreateshaunar_Skill" : "prvWriteshaunar_Skill" };
            if (!HasGlobalPrivileges(service, caller, names)) throw Refuse("An authorised catalogue administrator is required.");
        }

        private static bool HasGlobalPrivileges(IOrganizationService service, Guid caller, string[] names)
        {
            var query = new QueryExpression("privilege") { ColumnSet = new ColumnSet(false) };
            query.Criteria.AddCondition("name", ConditionOperator.In, names.Cast<object>().ToArray());
            var required = service.RetrieveMultiple(query).Entities;
            var rights = ((RetrieveUserPrivilegesResponse)service.Execute(new RetrieveUserPrivilegesRequest { UserId = caller })).RolePrivileges;
            return required.Count == names.Length &&
                required.All(privilege => rights.Any(right => right.PrivilegeId == privilege.Id && right.Depth == PrivilegeDepth.Global));
        }

        private static void ConfirmCatalogue(IPluginExecutionContext context, string requestId, Guid id)
        {
            context.OutputParameters["RequestId"] = Guid.Parse(requestId);
            context.OutputParameters["RecordId"] = id;
            context.OutputParameters["Verified"] = true;
        }

        private static void EnsureUniqueAssessment(IOrganizationService service, Guid apprenticeId, Entity row)
        {
            var query = new QueryExpression(AcademicInput.Table)
            {
                ColumnSet = new ColumnSet("shaunar_module", "shaunar_assessment", "shaunar_academicyear", "shaunar_assessmentattempt"),
            };
            query.Criteria.AddCondition(Apprentice, ConditionOperator.Equal, apprenticeId);
            if (ReadAll(service, query).Any(existing => existing.Id != row.Id && AcademicInput.Identity(existing) == AcademicInput.Identity(row)))
                throw Refuse("This apprentice already has an equivalent assessment.");
        }

        private static void ConditionalUpdate(IOrganizationService service, Entity current, Entity change)
        {
            change.RowVersion = current.RowVersion;
            if (string.IsNullOrEmpty(change.RowVersion)) throw Refuse("The required Dataverse row version was unavailable.");
            service.Execute(new UpdateRequest { Target = change, ConcurrencyBehavior = ConcurrencyBehavior.IfRowVersionMatches });
        }

        private static Entity? FindOne(IOrganizationService service, string entity, string field, object value)
        {
            var columns = entity switch
            {
                Assignment => new[] { Team, Manager, Generation, "shaunar_coordinationtoken", "versionnumber" },
                Receipt => new[] { "shaunar_initiator", "shaunar_operation", "shaunar_payloadhash", "shaunar_resultrecordid" },
                _ => Array.Empty<string>(),
            };
            var query = new QueryExpression(entity) { ColumnSet = new ColumnSet(columns), TopCount = 2 };
            query.Criteria.AddCondition(field, ConditionOperator.Equal, value);
            var rows = service.RetrieveMultiple(query).Entities;
            if (rows.Count > 1) throw Refuse("The expected unique Dataverse record was ambiguous.");
            return rows.SingleOrDefault();
        }

        private static IEnumerable<Entity> ReadAll(IOrganizationService service, QueryExpression query)
        {
            query.PageInfo = new PagingInfo { Count = 250, PageNumber = 1 };
            while (true)
            {
                var page = service.RetrieveMultiple(query);
                foreach (var row in page.Entities) yield return row;
                if (!page.MoreRecords) yield break;
                query.PageInfo.PageNumber++;
                query.PageInfo.PagingCookie = page.PagingCookie;
            }
        }

        private static IEnumerable<EntityReference> ProtectedRecords(IOrganizationService service, EntityReference apprentice)
        {
            yield return apprentice;
            foreach (var table in new[] { AcademicInput.Table, MilestoneInput.Table, CertificationInput.Table,
                SkillInput.Assignment, ReviewInput.Table })
            {
                var query = new QueryExpression(table) { ColumnSet = new ColumnSet(false) };
                query.Criteria.AddCondition(Apprentice, ConditionOperator.Equal, apprentice.Id);
                foreach (var row in ReadAll(service, query)) yield return row.ToEntityReference();
            }
        }

        private static void EnsureEnabled(IOrganizationService service, Guid id, bool manager)
        {
            var user = service.Retrieve("systemuser", id, new ColumnSet("isdisabled", "islicensed", "accessmode", "azureactivedirectoryobjectid"));
            if (user.GetAttributeValue<bool>("isdisabled") || !user.GetAttributeValue<bool>("islicensed") ||
                user.GetAttributeValue<OptionSetValue>("accessmode")?.Value != 0 ||
                user.GetAttributeValue<Guid>("azureactivedirectoryobjectid") == Guid.Empty)
                throw Refuse("The linked user is not eligible.");
            if (!manager) return;
            var query = new QueryExpression("role") { ColumnSet = new ColumnSet(false), TopCount = 1 };
            query.Criteria.AddCondition("name", ConditionOperator.Equal, "APSI Manager");
            query.AddLink("systemuserroles", "roleid", "roleid").LinkCriteria
                .AddCondition("systemuserid", ConditionOperator.Equal, id);
            if (service.RetrieveMultiple(query).Entities.Count != 1) throw Refuse("The selected user is not an eligible APSI Manager.");
        }

        private static EntityReference VerifiedTeam(IOrganizationService service, Entity assignment, Guid? currentManager)
        {
            var team = assignment.GetAttributeValue<EntityReference>(Team);
            if (team == null || team.LogicalName != "team") throw Refuse("The dedicated access team could not be verified.");
            var teamRow = service.Retrieve("team", team.Id, new ColumnSet("teamtype", "systemmanaged"));
            if (teamRow.GetAttributeValue<OptionSetValue>("teamtype")?.Value != 1 ||
                teamRow.GetAttributeValue<bool>("systemmanaged"))
                throw Refuse("The dedicated access team could not be verified.");
            VerifyMembership(service, team.Id, currentManager);
            return team;
        }

        private static void VerifyMembership(IOrganizationService service, Guid teamId, Guid? manager)
        {
            var query = new QueryExpression("systemuser") { ColumnSet = new ColumnSet(false), TopCount = 2 };
            query.AddLink("teammembership", "systemuserid", "systemuserid").LinkCriteria.AddCondition("teamid", ConditionOperator.Equal, teamId);
            var members = service.RetrieveMultiple(query).Entities;
            if (members.Count != (manager.HasValue ? 1 : 0) || (manager.HasValue && members[0].Id != manager.Value))
                throw Refuse("The dedicated team membership did not match the authoritative assignment.");
        }

        private static PrincipalAccess[] VerifyManagedShare(IOrganizationService service, EntityReference target, Guid teamId, bool newlyCreated = false)
        {
            var result = (RetrieveSharedPrincipalsAndAccessResponse)service.Execute(new RetrieveSharedPrincipalsAndAccessRequest { Target = target });
            var managed = result.PrincipalAccesses.Where(item => item.Principal.LogicalName == "team" && item.Principal.Id == teamId).ToArray();
            if (managed.Length != 1 || managed[0].AccessMask != AccessRights.ReadAccess ||
                (newlyCreated && result.PrincipalAccesses.Length != 1))
                throw Refuse("The dedicated managed Read share could not be verified.");
            return result.PrincipalAccesses;
        }

        private static AccessRights Rights(IOrganizationService service, Guid userId, EntityReference target) =>
            ((RetrievePrincipalAccessResponse)service.Execute(new RetrievePrincipalAccessRequest
            {
                Principal = new EntityReference("systemuser", userId), Target = target,
            })).AccessRights;

        internal static void RequireRights(IOrganizationService service, Guid userId, EntityReference target, AccessRights required)
        {
            if ((Rights(service, userId, target) & required) != required) throw Refuse("Dataverse denied the initiating caller.");
        }

        private static void RequireReadOnly(IOrganizationService service, Guid userId, EntityReference target)
        {
            if (Rights(service, userId, target) != AccessRights.ReadAccess)
                throw Refuse("The intended manager's effective Read-only access could not be verified.");
        }

        private static Guid? OptionalGuid(ParameterCollection parameters, string key) =>
            parameters.TryGetValue(key, out var value) && value != null && !Equals(value, Guid.Empty)
                ? RequiredGuid(parameters, key) : (Guid?)null;

        private static Guid RequiredGuid(ParameterCollection parameters, string key) =>
            parameters.TryGetValue(key, out var raw) && raw is Guid value && value != Guid.Empty
                ? value : throw Refuse("A required identifier was missing or invalid.");

        private static string Fingerprint(string operation, Guid apprentice, string generation, Guid? manager, Entity? fields)
        {
            string Encode(object? value)
            {
                var text = value is OptionSetValue choice ? choice.Value.ToString(CultureInfo.InvariantCulture)
                    : value is EntityReference reference ? reference.LogicalName + ":" + reference.Id.ToString("D")
                    : value is DateTime date ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
                    : value is decimal amount ? amount.ToString("G29", CultureInfo.InvariantCulture)
                    : Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
                return text.Length.ToString(CultureInfo.InvariantCulture) + ":" + text;
            }
            var parts = new[] { Encode(operation), Encode(apprentice), Encode(generation), Encode(manager) };
            var body = fields == null ? "" : string.Concat(fields.Attributes.OrderBy(entry => entry.Key, StringComparer.Ordinal)
                .Select(entry => Encode(entry.Key) + Encode(entry.Value)));
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(string.Concat(parts) + body))).Replace("-", "").ToLowerInvariant();
        }

        private static void Confirm(IPluginExecutionContext context, string requestId, Guid id, Guid apprentice, Guid? manager)
        {
            context.OutputParameters["RequestId"] = Guid.Parse(requestId);
            context.OutputParameters["ApprenticeId"] = apprentice;
            if (context.MessageName == ChangeAssignment) context.OutputParameters["ManagerId"] = manager ?? Guid.Empty;
            context.OutputParameters["RecordId"] = id;
            context.OutputParameters["Verified"] = true;
        }
        private static InvalidPluginExecutionException Refuse(string message) => new InvalidPluginExecutionException(message);
    }
}
