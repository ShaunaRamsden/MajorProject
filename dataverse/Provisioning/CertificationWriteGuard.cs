using System;
using System.Linq;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class CertificationWriteGuard : IPlugin
    {
        private readonly Guid selfServiceExecutor;

        public CertificationWriteGuard() { }
        public CertificationWriteGuard(string unsecure, string secure) { Guid.TryParse(secure, out selfServiceExecutor); }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context))
                throw new InvalidPluginExecutionException("The Dataverse execution context is unavailable.");
            if (SelfServiceWriteGuard.IsSelfServiceChild(context))
            {
                if (SelfServiceWriteGuard.AllowChild(context, selfServiceExecutor)) return;
                throw new InvalidPluginExecutionException("The verified self-service write context is unavailable.");
            }
            if (context.Stage != 20 || context.Mode != 0 || !context.IsInTransaction ||
                context.UserId != context.InitiatingUserId || context.ParentContext == null ||
                context.ParentContext.InitiatingUserId != context.InitiatingUserId ||
                !context.InputParameters.TryGetValue("Target", out var raw) || !(raw is Entity target) ||
                target.LogicalName != CertificationInput.Table)
                throw new InvalidPluginExecutionException("Certification writes require the verified provisioning action.");

            var parent = context.ParentContext.MessageName;
            var fields = CertificationInput.Parameters.Values;
            var today = MilestoneInput.UkToday();
            if (context.MessageName == "Create" && parent == ProvisioningPlugin.CreateCertification)
            {
                CertificationInput.Validate(target, today);
                CertificationInput.ValidateAchievement(target, null);
                return;
            }

            if (context.MessageName != "Update" || parent != ProvisioningPlugin.UpdateCertification ||
                !context.PreEntityImages.TryGetValue("Before", out var before) || target.Attributes.Keys.Any(key => !fields.Contains(key)))
                throw new InvalidPluginExecutionException("Certification updates may only change the approved certification fields.");
            var merged = new Entity(CertificationInput.Table);
            foreach (var field in fields)
                merged[field] = target.Attributes.TryGetValue(field, out var value) ? value :
                    before.Attributes.TryGetValue(field, out var original) ? original : null;
            CertificationInput.Validate(merged, today);
            CertificationInput.ValidateAchievement(merged, before);
        }
    }
}
