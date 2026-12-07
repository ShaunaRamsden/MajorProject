using System;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class ProvisioningStateGuard : IPlugin
    {
        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context))
                throw new InvalidPluginExecutionException("The Dataverse execution context is unavailable.");
            var parent = context.ParentContext;
            if (context.Stage != 20 || context.Mode != 0 || !context.IsInTransaction || parent == null ||
                parent.InitiatingUserId != context.InitiatingUserId || context.UserId != context.InitiatingUserId ||
                !(parent.MessageName == "shaunar_CreateAcademicAssessment" ||
                  parent.MessageName == "shaunar_ChangeManagerAssignment" ||
                  parent.MessageName == "shaunar_UpdateAcademicAssessment" || parent.MessageName == ProvisioningPlugin.CreateMilestone ||
                  parent.MessageName == ProvisioningPlugin.UpdateMilestone || parent.MessageName == ProvisioningPlugin.CreateCertification ||
                  parent.MessageName == ProvisioningPlugin.UpdateCertification))
                throw new InvalidPluginExecutionException("Provisioning state can only be changed by a verified APSI action.");

            if (context.PrimaryEntityName == "shaunar_managerassignment" && context.MessageName == "Update") return;
            if (context.PrimaryEntityName == "shaunar_provisioningrequest" && context.MessageName == "Create" &&
                parent.MessageName != "shaunar_UpdateAcademicAssessment") return;
            throw new InvalidPluginExecutionException("This provisioning state operation is unavailable.");
        }
    }
}
