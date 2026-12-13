using System;
using System.Linq;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class AcademicWriteGuard : IPlugin
    {
        private readonly Guid selfServiceExecutor;

        public AcademicWriteGuard() { }
        public AcademicWriteGuard(string unsecure, string secure) { Guid.TryParse(secure, out selfServiceExecutor); }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context))
                throw new InvalidPluginExecutionException("The Dataverse execution context is unavailable.");
            if (SelfServiceWriteGuard.IsSelfServiceChild(context))
            {
                if (SelfServiceWriteGuard.AllowChild(context, selfServiceExecutor)) return;
                throw new InvalidPluginExecutionException("The verified self-service write context is unavailable.");
            }
            if (context.Mode != 0 || context.Stage != 20 || !context.IsInTransaction ||
                context.UserId != context.InitiatingUserId ||
                !context.InputParameters.TryGetValue("Target", out var raw) || !(raw is Entity target) ||
                target.LogicalName != AcademicInput.Table)
                throw new InvalidPluginExecutionException("Academic changes require a verified synchronous operation.");

            if (context.MessageName == "Create")
            {
                if (context.ParentContext?.MessageName != "shaunar_CreateAcademicAssessment" ||
                    context.ParentContext.InitiatingUserId != context.InitiatingUserId)
                    throw new InvalidPluginExecutionException("Create assessments through the approved provisioning action.");
                AcademicInput.Validate(target);
                return;
            }

            if (context.MessageName != "Update" || !context.PreEntityImages.TryGetValue("Before", out var before))
                throw new InvalidPluginExecutionException("The academic record prior state could not be verified.");
            var parent = before.GetAttributeValue<EntityReference>("shaunar_apprentice")
                ?? throw new InvalidPluginExecutionException("The linked apprentice could not be verified.");
            if (target.Contains("shaunar_apprentice") || target.Contains("ownerid"))
                throw new InvalidPluginExecutionException("This edit cannot change the assessment owner or apprentice.");
            if (!(provider.GetService(typeof(IOrganizationServiceFactory)) is IOrganizationServiceFactory factory))
                throw new InvalidPluginExecutionException("The Dataverse caller service is unavailable.");
            var service = factory.CreateOrganizationService(context.InitiatingUserId);
            ProvisioningPlugin.RequireRights(service, context.InitiatingUserId, parent,
                AccessRights.WriteAccess | AccessRights.ShareAccess | AccessRights.AssignAccess);

            // Keep existing title and mark edits available. The new date fields require the conditional API.
            if ((target.Contains("shaunar_submissiondueon") || target.Contains("shaunar_submittedon")) &&
                context.ParentContext?.MessageName != "shaunar_UpdateAcademicAssessment")
                throw new InvalidPluginExecutionException("Use the approved academic update action for submission dates.");

            var merged = new Entity(AcademicInput.Table);
            foreach (var key in AcademicInput.Parameters.Values)
                merged[key] = target.Attributes.TryGetValue(key, out var value) ? value :
                    before.Attributes.TryGetValue(key, out var original) ? original : null;
            if (target.Attributes.Keys.Intersect(AcademicInput.Parameters.Values).Any()) AcademicInput.Validate(merged);
        }
    }
}
