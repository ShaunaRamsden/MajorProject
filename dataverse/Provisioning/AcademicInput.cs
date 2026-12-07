using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    internal static class AcademicInput
    {
        internal const string Table = "shaunar_academicassessmentrecord";
        internal const string Mark = "shaunar_mark";
        internal const string MarkedOn = "shaunar_markedon";

        internal static readonly Dictionary<string, string> Parameters = new Dictionary<string, string>
        {
            { "Assessment", "shaunar_assessment" }, { "Module", "shaunar_module" },
            { "AcademicYear", "shaunar_academicyear" }, { "Mark", Mark }, { "MarkedOn", MarkedOn },
            { "ModuleCredits", "shaunar_modulecredits" }, { "AssessmentWeighting", "shaunar_assessmentweighting" },
            { "AssessmentAttempt", "shaunar_assessmentattempt" }, { "SubmissionDueOn", "shaunar_submissiondueon" },
            { "SubmittedOn", "shaunar_submittedon" },
        };

        internal static void Validate(Entity row)
        {
            ValidateText(row, "shaunar_assessment", 200);
            ValidateText(row, "shaunar_module", 150);
            var year = row.GetAttributeValue<string>("shaunar_academicyear");
            if (year != null && (!Regex.IsMatch(year, @"^[0-9]{4}/[0-9]{2}$") ||
                (int.Parse(year.Substring(0, 4), CultureInfo.InvariantCulture) + 1) % 100 != int.Parse(year.Substring(5), CultureInfo.InvariantCulture)))
                throw new InvalidPluginExecutionException("Enter consecutive academic years in YYYY/YY format.");

            ValidatePercentage(row.GetAttributeValue<decimal?>(Mark));
            ValidatePercentage(row.GetAttributeValue<decimal?>("shaunar_assessmentweighting"));
            if (row.GetAttributeValue<int?>("shaunar_modulecredits") < 0 || row.GetAttributeValue<int?>("shaunar_assessmentattempt") < 1)
                throw new InvalidPluginExecutionException("Credits must be non-negative and an attempt must be positive.");
            if ((row.GetAttributeValue<decimal?>(Mark) == null) != (row.GetAttributeValue<DateTime?>(MarkedOn) == null))
                throw new InvalidPluginExecutionException("Provide the mark and marking date together.");
            foreach (var column in new[] { MarkedOn, "shaunar_submissiondueon", "shaunar_submittedon" })
            {
                var date = row.GetAttributeValue<DateTime?>(column);
                if (date.HasValue && (date.Value.TimeOfDay != TimeSpan.Zero || date.Value.Year < 1753))
                    throw new InvalidPluginExecutionException("Enter a valid Date Only value.");
            }
        }

        private static void ValidateText(Entity row, string column, int length)
        {
            var value = row.GetAttributeValue<string>(column);
            if (string.IsNullOrWhiteSpace(value) || value!.Length > length)
                throw new InvalidPluginExecutionException("Enter a valid assessment title and module.");
        }

        private static void ValidatePercentage(decimal? value)
        {
            if (value.HasValue && (value.Value < 0 || value.Value > 100 || decimal.Round(value.Value, 2) != value.Value))
                throw new InvalidPluginExecutionException("Percentages must be between 0 and 100 with up to two decimal places.");
        }

        internal static string Identity(Entity row)
        {
            var text = new StringBuilder();
            foreach (var column in new[] { "shaunar_module", "shaunar_assessment", "shaunar_academicyear", "shaunar_assessmentattempt" })
            {
                var raw = row.Attributes.TryGetValue(column, out var value) ? value : null;
                var field = raw is string label ? Regex.Replace(label.Trim(), @"\s+", " ").ToUpperInvariant()
                    : Convert.ToString(raw, CultureInfo.InvariantCulture) ?? "";
                text.Append(field.Length).Append(':').Append(field);
            }
            return text.ToString();
        }
    }
}
