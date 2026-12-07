using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    internal static class MilestoneInput
    {
        internal const string Table = "shaunar_apprenticemilestone";
        internal static readonly Dictionary<string, string> Parameters = new Dictionary<string, string>
        {
            { "Title", "shaunar_title" }, { "Description", "shaunar_description" },
            { "Category", "shaunar_category" }, { "DueOn", "shaunar_dueon" }, { "CompletedOn", "shaunar_completedon" },
        };

        internal static DateTime UkToday() =>
            TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById("GMT Standard Time")).Date;

        internal static void Validate(Entity row, DateTime today)
        {
            var title = row.GetAttributeValue<string>("shaunar_title");
            var description = row.GetAttributeValue<string>("shaunar_description");
            var category = row.GetAttributeValue<OptionSetValue>("shaunar_category")?.Value;
            var due = row.GetAttributeValue<DateTime?>("shaunar_dueon");
            var completed = row.GetAttributeValue<DateTime?>("shaunar_completedon");
            if (string.IsNullOrWhiteSpace(title) || title!.Length > 200 || description?.Length > 1000)
                throw new InvalidPluginExecutionException("Enter a milestone title and a description of up to 1,000 characters.");
            if (category != 587780000 && category != 587780001 && category != 587780002)
                throw new InvalidPluginExecutionException("Select a valid milestone category.");
            if (!IsDateOnly(due) || (completed.HasValue && (!IsDateOnly(completed) || completed.Value > today)))
                throw new InvalidPluginExecutionException("Enter a valid deadline and a completion date that is not in the future.");
        }

        private static bool IsDateOnly(DateTime? value) =>
            value.HasValue && value.Value.Year >= 1753 && value.Value.TimeOfDay == TimeSpan.Zero;
    }
}
