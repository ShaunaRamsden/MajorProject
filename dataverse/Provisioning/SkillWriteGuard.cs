using System;
using System.Linq;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class SkillWriteGuard : IPlugin
    {
        private readonly Guid selfServiceExecutor;

        public SkillWriteGuard() { }
        public SkillWriteGuard(string unsecure, string secure) { Guid.TryParse(secure, out selfServiceExecutor); }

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
                !context.InputParameters.TryGetValue("Target", out var raw) || !(raw is Entity target))
                throw new InvalidPluginExecutionException("Skill writes require the verified provisioning action.");

            var parent = context.ParentContext.MessageName;
            if (target.LogicalName == SkillInput.Catalogue && context.MessageName == "Create" && parent == ProvisioningPlugin.CreateSkill &&
                target.Attributes.Keys.All(SkillInput.CatalogueParameters.Values.Contains))
            {
                SkillInput.ValidateCatalogue(target);
                return;
            }
            if (target.LogicalName == SkillInput.Catalogue && context.MessageName == "Update" && parent == ProvisioningPlugin.UpdateSkill &&
                target.Attributes.Keys.All(SkillInput.CatalogueParameters.Values.Contains) &&
                context.PreEntityImages.TryGetValue("Before", out var catalogue))
            {
                var originalReference = catalogue.GetAttributeValue<string>(SkillInput.Reference);
                if (target.Contains(SkillInput.Reference) &&
                    !string.Equals(target.GetAttributeValue<string>(SkillInput.Reference), originalReference, StringComparison.Ordinal))
                    throw new InvalidPluginExecutionException("Keep the original catalogue reference.");
                var merged = new Entity(SkillInput.Catalogue);
                foreach (var field in SkillInput.CatalogueParameters.Values)
                    merged[field] = target.Attributes.TryGetValue(field, out var value) ? value :
                        catalogue.Attributes.TryGetValue(field, out var previous) ? previous : null;
                SkillInput.ValidateCatalogue(merged);
                return;
            }
            var today = MilestoneInput.UkToday();
            if (target.LogicalName == SkillInput.Assignment && context.MessageName == "Create" && parent == ProvisioningPlugin.AssignSkill &&
                target.GetAttributeValue<EntityReference>(SkillInput.Skill)?.LogicalName == SkillInput.Catalogue &&
                target.GetAttributeValue<EntityReference>("shaunar_apprentice")?.LogicalName == "shaunar_apprentice" &&
                target.GetAttributeValue<EntityReference>("ownerid")?.LogicalName == "systemuser" &&
                !string.IsNullOrWhiteSpace(target.GetAttributeValue<string>(SkillInput.Label)) &&
                target.GetAttributeValue<DateTime?>(SkillInput.StageUpdatedOn) == SkillInput.UpdatedOn(target, null, today))
                return;

            if (target.LogicalName == SkillInput.Assignment && context.MessageName == "Update" && parent == ProvisioningPlugin.UpdateApprenticeSkill &&
                target.Attributes.Keys.All(key => key == SkillInput.Stage || key == SkillInput.StageUpdatedOn) &&
                context.PreEntityImages.TryGetValue("Before", out var assignment) &&
                target.GetAttributeValue<DateTime?>(SkillInput.StageUpdatedOn) == SkillInput.UpdatedOn(target, assignment, today))
                return;

            throw new InvalidPluginExecutionException("The skill write or relationship change is unavailable.");
        }
    }
}
