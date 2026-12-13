using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using static Apsi.Dataverse.SelfServiceInput;

namespace Apsi.Dataverse
{
    public sealed partial class ProvisioningPlugin
    {
        private static void RunPreferences(IPluginExecutionContext context, IOrganizationService service)
        {
            var owner = context.InitiatingUserId;
            var columns = new ColumnSet(PreferenceFields.Concat(new[] { "shaunar_user", "ownerid", "statecode", "versionnumber" }).ToArray());
            var row = UniqueRow(service, Preference, "shaunar_user", owner, columns);
            if (row != null) VerifyPreferenceOwner(row, owner);
            if (context.MessageName == GetPreferences)
            {
                foreach (var item in Flags)
                    context.OutputParameters[item.Key] = row?.GetAttributeValue<bool>(item.Value) ?? false;
                foreach (var item in LeadTimes)
                {
                    var days = row?.GetAttributeValue<int>(item.Value.Field) ?? item.Value.Default;
                    if (!ValidLead(item.Key, days)) throw Refuse("The saved reminder lead time is invalid.");
                    context.OutputParameters[item.Key] = days;
                }
                context.OutputParameters["Exists"] = row != null;
                context.OutputParameters["RowVersion"] = row == null ? "" : RequireVersion(row);
                return;
            }

            var input = context.InputParameters;
            var revision = Text(input, "ExpectedRowVersion", 128);
            var request = RequestId(context);
            var patch = new Entity(Preference);
            foreach (var item in Flags) patch[item.Value] = Required<bool>(input, item.Key);
            foreach (var item in LeadTimes)
            {
                var days = Required<int>(input, item.Key);
                if (!ValidLead(item.Key, days)) throw Refuse("Select an approved reminder lead time.");
                patch[item.Value.Field] = days;
            }
            if (patch.GetAttributeValue<bool>(Flags["ManagerEscalations"])) EnsureEnabled(service, owner, true);
            if (Flags.Where(item => item.Key != "SubmissionUpdates" && item.Key != "ManagerEscalations")
                .Any(item => patch.GetAttributeValue<bool>(item.Value)) && OwnProfile(service, owner) == null)
                throw Refuse("An active linked apprentice is required for personal reminders.");
            var fingerprint = Fingerprint(context.MessageName, owner, revision ?? "", null, patch);
            if (Replay(service, context, request, fingerprint) is Guid replay)
            {
                if (row?.Id != replay) throw Refuse("The recorded preference result could not be verified.");
                ConfirmSelfService(context, request, replay);
                return;
            }

            Guid id;
            if (row == null)
            {
                if (revision != null) throw Refuse("The preference row has changed. Refresh before saving.");
                patch["shaunar_name"] = Guid.NewGuid().ToString("D");
                patch["shaunar_user"] = new EntityReference("systemuser", owner);
                patch["ownerid"] = new EntityReference("systemuser", owner);
                id = service.Create(patch);
            }
            else
            {
                CheckVersion(row, revision);
                patch.Id = row.Id;
                ConditionalUpdate(service, row, patch);
                id = row.Id;
            }
            var saved = service.Retrieve(Preference, id, columns);
            VerifyPreferenceOwner(saved, owner);
            if (!MatchesFields(patch, saved, PreferenceFields)) throw Refuse("The saved preferences could not be verified.");
            RecordReceipt(service, context, request, fingerprint, id);
            ConfirmSelfService(context, request, id);
        }

        private static void VerifyPreferenceOwner(Entity row, Guid owner)
        {
            if (!Active(row) || !HasOwner(row, owner) || !References(row, "shaunar_user", "systemuser", owner))
                throw Refuse("The active preference owner could not be verified.");
        }
    }
}
