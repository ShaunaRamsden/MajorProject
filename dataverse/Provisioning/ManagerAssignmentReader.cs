using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace Apsi.Dataverse
{
    public sealed partial class ProvisioningPlugin
    {
        internal const string ReadAssignments = "shaunar_ReadManagerAssignments";

        private static void ReadAssignmentScope(IPluginExecutionContext context, IOrganizationServiceFactory factory)
        {
            if (context.Stage != 30 || context.Mode != 0 || context.UserId == Guid.Empty ||
                context.UserId != context.InitiatingUserId)
                throw Refuse("The assignment reader requires the initiating caller.");

            if (!context.InputParameters.TryGetValue("ApprenticeIds", out var raw) || !(raw is string ids) ||
                !context.InputParameters.TryGetValue("AdministratorView", out var view) || !(view is bool administrator))
                throw Refuse("The assignment scope is invalid.");

            var requested = ParseAssignmentScope(ids);
            var callerId = context.InitiatingUserId;
            var caller = factory.CreateOrganizationService(callerId);
            // The organisation-owned assignment table stays private to operational roles.
            // This service only reads verified, caller-readable profile IDs and returns a fixed projection.
            var source = factory.CreateOrganizationService(null);
            if (administrator)
            {
                if (!HasGlobalPrivileges(source, callerId, new[]
                    { "prvWriteshaunar_Apprentice", "prvShareshaunar_Apprentice", "prvAssignshaunar_Apprentice" }))
                    throw Refuse("An authorised APSI administrator is required.");
            }
            else if (!CanReadAsManager(source, callerId))
            {
                WriteAssignmentScope(context, new List<AssignmentScopeRow>());
                return;
            }

            var profiles = new QueryExpression(Apprentice)
            {
                ColumnSet = new ColumnSet("ownerid", "shaunar_dataverseuser", "statecode"),
            };
            profiles.Criteria.AddCondition("shaunar_apprenticeid", ConditionOperator.In, requested.Cast<object>().ToArray());
            var result = new List<AssignmentScopeRow>();
            foreach (var profile in ReadAll(caller, profiles))
            {
                if (!requested.Contains(profile.Id)) throw Refuse("Dataverse returned an unexpected profile.");
                var linked = profile.GetAttributeValue<EntityReference>("shaunar_dataverseuser");
                if (!administrator && (profile.GetAttributeValue<OptionSetValue>("statecode")?.Value != 0 ||
                    linked?.LogicalName != "systemuser" || linked.Id == callerId ||
                    profile.GetAttributeValue<EntityReference>("ownerid")?.Equals(linked) != true))
                    continue;

                var query = new QueryExpression(Assignment)
                {
                    ColumnSet = new ColumnSet(Manager, Generation, "statecode"), TopCount = 2,
                };
                query.Criteria.AddCondition(Apprentice, ConditionOperator.Equal, profile.Id);
                var rows = source.RetrieveMultiple(query).Entities;
                var assignment = rows.Count == 1 ? rows[0] : null;
                var primary = assignment?.GetAttributeValue<EntityReference>(Manager);
                var generation = assignment?.GetAttributeValue<string>(Generation);
                var verified = assignment?.GetAttributeValue<OptionSetValue>("statecode")?.Value == 0 &&
                    Guid.TryParseExact(generation, "D", out var revision) && revision != Guid.Empty &&
                    IsValidAssignmentManager(primary, linked?.Id);

                if (!administrator)
                {
                    if (verified && primary?.Id == callerId)
                        result.Add(new AssignmentScopeRow { ApprenticeId = profile.Id, State = "assigned", ManagerId = callerId });
                    continue;
                }

                var row = new AssignmentScopeRow { ApprenticeId = profile.Id, State = "review" };
                if (verified && primary == null)
                {
                    row.State = "unassigned";
                    row.Revision = generation;
                }
                else if (primary?.LogicalName == "systemuser" && primary.Id != Guid.Empty)
                {
                    row.ManagerId = primary.Id;
                    if (verified && CanReadAsManager(source, primary.Id))
                    {
                        row.State = "assigned";
                        row.Revision = generation;
                    }
                }
                result.Add(row);
            }
            WriteAssignmentScope(context, result);
        }

        internal static HashSet<Guid> ParseAssignmentScope(string raw)
        {
            if (raw.Length > 1479) throw Refuse("The assignment scope is invalid.");
            var ids = new HashSet<Guid>();
            foreach (var value in raw.Split(','))
            {
                if (!Guid.TryParseExact(value, "D", out var id) || id == Guid.Empty || !ids.Add(id))
                    throw Refuse("The assignment scope is invalid.");
            }
            return ids;
        }

        private static bool IsValidAssignmentManager(EntityReference? primary, Guid? apprenticeUser) =>
            primary == null || (primary.LogicalName == "systemuser" && primary.Id != Guid.Empty && primary.Id != apprenticeUser);

        private static bool CanReadAsManager(IOrganizationService source, Guid id)
        {
            var query = new QueryExpression("systemuser") { ColumnSet = new ColumnSet(false), TopCount = 1 };
            query.Criteria.AddCondition("systemuserid", ConditionOperator.Equal, id);
            query.Criteria.AddCondition("isdisabled", ConditionOperator.Equal, false);
            query.Criteria.AddCondition("islicensed", ConditionOperator.Equal, true);
            query.Criteria.AddCondition("accessmode", ConditionOperator.Equal, 0);
            query.Criteria.AddCondition("applicationid", ConditionOperator.Null);
            query.Criteria.AddCondition("azureactivedirectoryobjectid", ConditionOperator.NotNull);
            query.AddLink("systemuserroles", "systemuserid", "systemuserid")
                .AddLink("role", "roleid", "roleid").LinkCriteria.AddCondition("name", ConditionOperator.Equal, "APSI Manager");
            return source.RetrieveMultiple(query).Entities.Count == 1;
        }

        private static void WriteAssignmentScope(IPluginExecutionContext context, List<AssignmentScopeRow> rows)
        {
            using var stream = new MemoryStream();
            new DataContractJsonSerializer(typeof(List<AssignmentScopeRow>)).WriteObject(stream, rows);
            context.OutputParameters["Assignments"] = Encoding.UTF8.GetString(stream.ToArray());
        }

        [DataContract]
        private sealed class AssignmentScopeRow
        {
            [DataMember(Name = "apprenticeId")] public Guid ApprenticeId { get; set; }
            [DataMember(Name = "state")] public string State { get; set; } = "";
            [DataMember(Name = "managerId")] public Guid? ManagerId { get; set; }
            [DataMember(Name = "revision")] public string? Revision { get; set; }
        }
    }
}
