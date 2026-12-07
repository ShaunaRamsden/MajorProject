using System;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class ReviewProvisioningStep : IPlugin
    {
        private readonly Guid executor;

        public ReviewProvisioningStep() { }
        public ReviewProvisioningStep(string unsecure, string secure) { Guid.TryParse(secure, out executor); }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context) ||
                !ReviewInput.IsExecutor(context, executor))
                throw new InvalidPluginExecutionException("The verified review execution step is unavailable.");
            if (!ReviewInput.AcceptsParameters(context.MessageName, context.InputParameters.Keys))
                throw new InvalidPluginExecutionException("The review action received unsupported parameters.");
            if (!(provider.GetService(typeof(IOrganizationServiceFactory)) is IOrganizationServiceFactory factory))
                throw new InvalidPluginExecutionException("The Dataverse review service is unavailable.");

            var service = factory.CreateOrganizationService(executor);
            var reader = factory.CreateOrganizationService(context.InitiatingUserId);
            if (context.MessageName == ReviewInput.ReadAssignmentAction) ProvisioningPlugin.ReadReviewAssignment(context, service, reader);
            else ProvisioningPlugin.SaveReview(context, service, reader);
        }
    }
}
