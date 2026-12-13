using System;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class SelfServiceProvisioningStep : IPlugin
    {
        private readonly Guid executor;

        public SelfServiceProvisioningStep() { }
        public SelfServiceProvisioningStep(string unsecure, string secure) { Guid.TryParse(secure, out executor); }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context) ||
                !SelfServiceInput.IsExecutor(context, executor) ||
                !SelfServiceInput.Accepts(context.MessageName, context.InputParameters.Keys) ||
                !(provider.GetService(typeof(IOrganizationServiceFactory)) is IOrganizationServiceFactory factory))
                throw SelfServiceInput.Invalid("The verified APSI self-service step is unavailable.");
            ProvisioningPlugin.RunSelfService(context, factory.CreateOrganizationService(executor),
                factory.CreateOrganizationService(context.InitiatingUserId));
        }
    }
}
