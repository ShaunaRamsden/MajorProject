using System;
using System.Linq;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    public sealed class ReviewWriteGuard : IPlugin
    {
        private readonly Guid executor;

        public ReviewWriteGuard() { }
        public ReviewWriteGuard(string unsecure, string secure) { Guid.TryParse(secure, out executor); }

        public void Execute(IServiceProvider provider)
        {
            if (!(provider.GetService(typeof(IPluginExecutionContext)) is IPluginExecutionContext context) ||
                !ReviewInput.IsChild(context, executor) ||
                !context.InputParameters.TryGetValue("Target", out var raw) || !(raw is Entity target) ||
                target.LogicalName != ReviewInput.Table)
                throw new InvalidPluginExecutionException("Review writes require the verified review action.");

            var operation = context.ParentContext.MessageName;
            if (target.Attributes.Keys.Any(key => !ReviewInput.Fields(operation).Contains(key)))
                throw new InvalidPluginExecutionException("The requested review field is unavailable.");
            if (context.MessageName == "Create" && operation == ReviewInput.ScheduleAction &&
                target.GetAttributeValue<OptionSetValue>(ReviewInput.Status)?.Value == ReviewInput.ScheduledChoice &&
                target.GetAttributeValue<EntityReference>("ownerid")?.LogicalName == "systemuser" &&
                target.GetAttributeValue<EntityReference>("shaunar_apprentice")?.LogicalName == "shaunar_apprentice")
            {
                ReviewInput.ValidateSchedule(target, true);
                return;
            }

            if (context.MessageName != "Update" || operation == ReviewInput.ScheduleAction ||
                !context.PreEntityImages.TryGetValue("Before", out var original) ||
                original.GetAttributeValue<OptionSetValue>(ReviewInput.Status)?.Value != ReviewInput.ScheduledChoice)
                throw new InvalidPluginExecutionException("Only scheduled reviews can be updated.");
            if (operation == ReviewInput.CompleteAction)
            {
                if (target.GetAttributeValue<OptionSetValue>(ReviewInput.Status)?.Value != ReviewInput.CompleteChoice)
                    throw new InvalidPluginExecutionException("A completion must set the review to Complete.");
                ReviewInput.ValidateCompletion(target, MilestoneInput.UkToday());
            }
            else ReviewInput.ValidateSchedule(target, operation == ReviewInput.EditAction);
        }
    }
}
