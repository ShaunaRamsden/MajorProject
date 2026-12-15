using System;
using System.Linq;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class ApprenticeOnboardingStep : IPlugin
    {
        private readonly Guid executor;

        public ApprenticeOnboardingStep() { }
        public ApprenticeOnboardingStep(string unsecure, string secure) { Guid.TryParse(secure, out executor); }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context) ||
                !IsOnboarding(context, executor) ||
                !(provider.GetService(typeof(IOrganizationServiceFactory)) is IOrganizationServiceFactory factory))
                throw new InvalidPluginExecutionException("The verified apprentice onboarding step is unavailable.");

            ProvisioningPlugin.InitialiseNewApprentice(context, factory.CreateOrganizationService(executor));
        }

        internal static bool IsOnboarding(IPluginExecutionContext context, Guid executor) =>
            context.MessageName == "Create" && context.PrimaryEntityName == "shaunar_apprentice" &&
            context.PrimaryEntityId != Guid.Empty && context.Mode == 0 && context.Stage == 40 &&
            context.IsInTransaction && executor != Guid.Empty && context.UserId == executor &&
            context.InitiatingUserId != Guid.Empty && context.InitiatingUserId != executor &&
            context.InputParameters.TryGetValue("Target", out var target) &&
            target is Entity profile && profile.LogicalName == "shaunar_apprentice";

        internal static bool IsAssignmentCreate(IPluginExecutionContext context, Guid executor)
        {
            var parent = context.ParentContext;
            if (parent == null || !IsOnboarding(parent, executor) || context.UserId != executor ||
                context.InitiatingUserId != parent.InitiatingUserId || context.Stage != 20 ||
                context.Mode != 0 || !context.IsInTransaction || context.MessageName != "Create" ||
                context.PrimaryEntityName != "shaunar_managerassignment" ||
                !context.InputParameters.TryGetValue("Target", out var raw) || !(raw is Entity target) ||
                target.LogicalName != "shaunar_managerassignment")
                return false;

            var fields = new[] { "shaunar_name", "shaunar_apprentice", "shaunar_accessteam",
                "shaunar_assignmentgeneration", "shaunar_coordinationtoken" };
            var apprentice = target.GetAttributeValue<EntityReference>("shaunar_apprentice");
            var team = target.GetAttributeValue<EntityReference>("shaunar_accessteam");
            return target.Attributes.Count == fields.Length && fields.All(target.Contains) &&
                apprentice?.LogicalName == "shaunar_apprentice" && apprentice.Id == parent.PrimaryEntityId &&
                team?.LogicalName == "team" && team.Id == apprentice.Id &&
                IsToken(target, "shaunar_assignmentgeneration") && IsToken(target, "shaunar_coordinationtoken");
        }

        private static bool IsToken(Entity row, string field) =>
            Guid.TryParseExact(row.GetAttributeValue<string>(field), "D", out var value) && value != Guid.Empty;
    }
}
