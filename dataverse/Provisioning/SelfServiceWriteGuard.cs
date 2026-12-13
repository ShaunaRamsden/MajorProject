using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using static Apsi.Dataverse.SelfServiceInput;

namespace Apsi.Dataverse
{
    public sealed class SelfServiceWriteGuard : IPlugin
    {
        private readonly Guid executor;

        public SelfServiceWriteGuard() { }
        public SelfServiceWriteGuard(string unsecure, string secure) { Guid.TryParse(secure, out executor); }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context))
                throw Invalid("The self-service write context is unavailable.");
            // Existing administrator profile updates use their established caller path.
            if (context.PrimaryEntityName == "shaunar_apprentice" && !IsAction(context.ParentContext?.MessageName ?? "")) return;
            if (!AllowChild(context, executor)) throw Invalid("Use the approved APSI self-service operation.");
        }

        internal static bool IsSelfServiceChild(IPluginExecutionContext context) => IsAction(context.ParentContext?.MessageName ?? "");

        internal static bool AllowChild(IPluginExecutionContext context, Guid executor)
        {
            var parent = context.ParentContext;
            return parent != null && IsExecutor(parent, executor) && context.UserId == executor &&
                context.InitiatingUserId == parent.InitiatingUserId && context.Stage == 20 && context.Mode == 0 && context.IsInTransaction &&
                context.InputParameters.TryGetValue("Target", out var raw) && raw is Entity target &&
                target.LogicalName == context.PrimaryEntityName &&
                AllowsFields(parent.MessageName, context.MessageName, target.LogicalName, target.Attributes.Keys);
        }

        internal static bool AllowsFields(string action, string message, string table, IEnumerable<string> fields)
        {
            var create = message == "Create";
            var update = message == "Update";
            if ((!create && !update) || !fields.Any()) return false;
            string[] allowed;
            if (table == "shaunar_provisioningrequest" && create &&
                (action == Profile || action == Save || action == Decide || action == SavePreferences))
                allowed = new[] { "shaunar_requestid", "shaunar_initiator", "shaunar_operation", "shaunar_payloadhash", "shaunar_resultrecordid" };
            else if (table == "shaunar_managerassignment" && update && action == Decide)
                allowed = new[] { "shaunar_coordinationtoken" };
            else if (table == History && create && (action == Save || action == Decide))
                allowed = new[] { "shaunar_eventkey", "shaunar_submission", "shaunar_actor", "shaunar_eventtype", "shaunar_snapshot", "ownerid" };
            else if (table == Submission && action == Save)
                allowed = PayloadFields.Concat(new[] { State, TargetVersion, "shaunar_submittedutc" }).Concat(create
                    ? Targets.Values.Select(item => item.Lookup).Concat(new[] { Kind, Slot, "shaunar_name", "shaunar_apprentice", "ownerid" })
                    : Array.Empty<string>()).ToArray();
            else if (table == Submission && action == Decide && update)
                allowed = new[] { State, Feedback, Slot, "shaunar_decidedby", "shaunar_decidedutc" };
            else if (table == Preference && action == SavePreferences)
                allowed = PreferenceFields.Concat(create ? new[] { "shaunar_name", "shaunar_user", "ownerid" } : Array.Empty<string>()).ToArray();
            else if (table == "shaunar_apprentice" && action == Profile && update)
                allowed = new[] { PreferredName };
            else if (action == Decide && update)
                allowed = table switch
                {
                    AcademicInput.Table => new[] { "shaunar_submittedon" },
                    "shaunar_apprenticemilestone" => new[] { "shaunar_completedon" },
                    CertificationInput.Table => new[] { CertificationInput.Status, CertificationInput.AchievedOn },
                    SkillInput.Assignment => new[] { SkillInput.Stage, SkillInput.StageUpdatedOn },
                    _ => Array.Empty<string>(),
                };
            else return false;

            return fields.All(allowed.Contains);
        }
    }
}
