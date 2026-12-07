using System;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class MilestoneWriteGuard : IPlugin
    {
        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context) ||
                context.Stage != 20 || context.Mode != 0 || !context.IsInTransaction ||
                context.UserId != context.InitiatingUserId || context.ParentContext == null ||
                context.ParentContext.InitiatingUserId != context.InitiatingUserId ||
                !context.InputParameters.TryGetValue("Target", out var raw) || !(raw is Entity target) ||
                target.LogicalName != MilestoneInput.Table)
                throw new InvalidPluginExecutionException("Milestone writes require the verified provisioning action.");
            var parent = context.ParentContext.MessageName;
            if (context.MessageName == "Create" && parent == ProvisioningPlugin.CreateMilestone)
            {
                MilestoneInput.Validate(target, MilestoneInput.UkToday());
                return;
            }
            if (context.MessageName != "Update" || parent != ProvisioningPlugin.UpdateMilestone ||
                !context.PreEntityImages.TryGetValue("Before", out var before) ||
                target.Contains("ownerid") || target.Contains("shaunar_apprentice"))
                throw new InvalidPluginExecutionException("Milestone owner and apprentice must remain unchanged.");
            var merged = new Entity(MilestoneInput.Table);
            foreach (var key in MilestoneInput.Parameters.Values)
                merged[key] = target.Attributes.TryGetValue(key, out var value) ? value :
                    before.Attributes.TryGetValue(key, out var original) ? original : null;
            MilestoneInput.Validate(merged, MilestoneInput.UkToday());
        }
    }
}
