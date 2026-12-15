using System;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class ProvisioningStateGuard : IPlugin
    {
        private readonly Guid reviewExecutor;
        private readonly Guid selfServiceExecutor;
        private readonly Guid onboardingExecutor;

        public ProvisioningStateGuard() { }
        public ProvisioningStateGuard(string unsecure, string secure)
        {
            var values = secure?.Split('|');
            Guid.TryParse(values?[0], out reviewExecutor);
            if (values?.Length >= 2) Guid.TryParse(values[1], out selfServiceExecutor);
            if (values?.Length == 3) Guid.TryParse(values[2], out onboardingExecutor);
        }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context))
                throw new InvalidPluginExecutionException("The Dataverse execution context is unavailable.");
            if (ApprenticeOnboardingStep.IsAssignmentCreate(context, onboardingExecutor)) return;
            if (SelfServiceWriteGuard.IsSelfServiceChild(context))
            {
                if (SelfServiceWriteGuard.AllowChild(context, selfServiceExecutor)) return;
                throw new InvalidPluginExecutionException("The verified self-service write context is unavailable.");
            }
            var parent = context.ParentContext;
            if (parent != null && ReviewInput.IsAction(parent.MessageName))
            {
                if (ReviewInput.IsChild(context, reviewExecutor) &&
                    ((context.PrimaryEntityName == "shaunar_managerassignment" && context.MessageName == "Update" &&
                      context.InputParameters.TryGetValue("Target", out var raw) && raw is Entity claim &&
                      claim.Attributes.Count == 1 && claim.Contains("shaunar_coordinationtoken")) ||
                     (context.PrimaryEntityName == "shaunar_provisioningrequest" && context.MessageName == "Create")))
                    return;
                throw new InvalidPluginExecutionException("Review provisioning state requires the verified review step.");
            }
            if (context.Stage != 20 || context.Mode != 0 || !context.IsInTransaction || parent == null ||
                parent.InitiatingUserId != context.InitiatingUserId || context.UserId != context.InitiatingUserId ||
                !(parent.MessageName == "shaunar_CreateAcademicAssessment" ||
                  parent.MessageName == "shaunar_ChangeManagerAssignment" ||
                  parent.MessageName == "shaunar_UpdateAcademicAssessment" || parent.MessageName == ProvisioningPlugin.CreateMilestone ||
                  parent.MessageName == ProvisioningPlugin.UpdateMilestone || parent.MessageName == ProvisioningPlugin.CreateCertification ||
                  parent.MessageName == ProvisioningPlugin.UpdateCertification || parent.MessageName == ProvisioningPlugin.AssignSkill ||
                  parent.MessageName == ProvisioningPlugin.UpdateApprenticeSkill || parent.MessageName == ProvisioningPlugin.CreateSkill ||
                  parent.MessageName == ProvisioningPlugin.UpdateSkill))
                throw new InvalidPluginExecutionException("Provisioning state can only be changed by a verified APSI action.");

            if (context.PrimaryEntityName == "shaunar_managerassignment" && context.MessageName == "Update" &&
                parent.MessageName != ProvisioningPlugin.CreateSkill && parent.MessageName != ProvisioningPlugin.UpdateSkill) return;
            if (context.PrimaryEntityName == "shaunar_provisioningrequest" && context.MessageName == "Create" &&
                parent.MessageName != "shaunar_UpdateAcademicAssessment") return;
            throw new InvalidPluginExecutionException("This provisioning state operation is unavailable.");
        }
    }
}
