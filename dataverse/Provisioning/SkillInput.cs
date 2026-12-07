using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    internal static class SkillInput
    {
        internal const string Catalogue = "shaunar_skill";
        internal const string Assignment = "shaunar_apprenticeskill";
        internal const string Skill = "shaunar_skill";
        internal const string Name = "shaunar_skillname";
        internal const string Reference = "shaunar_cataloguereference";
        internal const string Kind = "shaunar_skillkind";
        internal const string Description = "shaunar_description";
        internal const string Label = "shaunar_apprenticeskilllabel";
        internal const string Stage = "shaunar_evidencestage";
        internal const string StageUpdatedOn = "shaunar_stageupdatedon";
        internal static readonly Dictionary<string, string> CatalogueParameters = new Dictionary<string, string>
        {
            { "Name", Name }, { "Reference", Reference }, { "Kind", Kind }, { "Description", Description },
        };
        internal static readonly Dictionary<string, string> AssignmentParameters = new Dictionary<string, string>
        {
            { "Stage", Stage },
        };

        internal static void ValidateCatalogue(Entity row)
        {
            var name = row.GetAttributeValue<string>(Name);
            var reference = row.GetAttributeValue<string>(Reference);
            var description = row.GetAttributeValue<string>(Description);
            var kind = row.GetAttributeValue<OptionSetValue>(Kind)?.Value;
            if (string.IsNullOrWhiteSpace(name) || name!.Length > 160 ||
                string.IsNullOrWhiteSpace(reference) || reference!.Length > 80 || description?.Length > 1000 ||
                !SupportedChoice(kind))
                throw new InvalidPluginExecutionException("Enter a valid catalogue name, reference, description and classification.");
        }

        internal static void ValidateStage(Entity row)
        {
            if (!SupportedChoice(row.GetAttributeValue<OptionSetValue>(Stage)?.Value))
                throw new InvalidPluginExecutionException("Select a valid evidence stage.");
        }

        internal static DateTime UpdatedOn(Entity incoming, Entity? original, DateTime today)
        {
            ValidateStage(incoming);
            if (original == null) return today;
            var previousDay = original.GetAttributeValue<DateTime?>(StageUpdatedOn);
            if (!previousDay.HasValue || previousDay.Value.TimeOfDay != TimeSpan.Zero || previousDay.Value > today)
                throw new InvalidPluginExecutionException("The existing stage date could not be verified.");
            return Equals(incoming[Stage], original.GetAttributeValue<OptionSetValue>(Stage)) ? previousDay.Value : today;
        }

        private static bool SupportedChoice(int? value) => value == 587780000 || value == 587780001 || value == 587780002;
    }
}
