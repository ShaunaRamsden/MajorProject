using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    internal static class CertificationInput
    {
        internal const string Table = "shaunar_certificationrecord";
        internal const string Status = "shaunar_certificationstatus";
        internal const string AchievedOn = "shaunar_achievedon";
        internal const string ExpiresOn = "shaunar_expirydate";
        internal const int Planned = 587780000;
        internal const int InProgress = 587780001;
        internal const int Achieved = 587780002;
        internal static readonly Dictionary<string, string> Parameters = new Dictionary<string, string>
        {
            { "Name", "shaunar_certificationname" }, { "Provider", "shaunar_provider" }, { "Status", Status },
            { "TargetOn", "shaunar_targetcompletiondate" }, { "AchievedOn", AchievedOn }, { "ExpiresOn", ExpiresOn },
        };

        internal static void Validate(Entity row, DateTime today)
        {
            var name = row.GetAttributeValue<string>("shaunar_certificationname");
            var provider = row.GetAttributeValue<string>("shaunar_provider");
            var status = row.GetAttributeValue<OptionSetValue>(Status)?.Value;
            if (string.IsNullOrWhiteSpace(name) || name!.Length > 200 ||
                string.IsNullOrWhiteSpace(provider) || provider!.Length > 150)
                throw new InvalidPluginExecutionException("Enter a valid certification title and provider.");
            if (status != Planned && status != InProgress && status != Achieved)
                throw new InvalidPluginExecutionException("Select a valid certification status.");

            var target = row.GetAttributeValue<DateTime?>("shaunar_targetcompletiondate");
            var achieved = row.GetAttributeValue<DateTime?>(AchievedOn);
            var expiry = row.GetAttributeValue<DateTime?>(ExpiresOn);
            if (!IsDateOnly(target) || !IsDateOnly(achieved) || !IsDateOnly(expiry) || achieved > today)
                throw new InvalidPluginExecutionException("Enter valid calendar dates and an achievement date on or before today.");
            if ((status != Achieved && (achieved.HasValue || expiry.HasValue)) || expiry < achieved)
                throw new InvalidPluginExecutionException("Achievement and expiry dates require Achieved status, and expiry must be on or after achievement.");
        }

        internal static void ValidateAchievement(Entity row, Entity? original)
        {
            bool isAchieved = row.GetAttributeValue<OptionSetValue>(Status)?.Value == Achieved;
            bool wasAchieved = original?.GetAttributeValue<OptionSetValue>(Status)?.Value == Achieved;
            var date = row.GetAttributeValue<DateTime?>(AchievedOn);
            if (isAchieved && !wasAchieved && !date.HasValue)
                throw new InvalidPluginExecutionException("Enter the achievement date.");
            if (!wasAchieved) return;
            var originalDate = original!.GetAttributeValue<DateTime?>(AchievedOn);
            var originalExpiry = original.GetAttributeValue<DateTime?>(ExpiresOn);
            if (!isAchieved || (originalDate.HasValue && originalDate != date) ||
                (originalExpiry.HasValue && originalExpiry != row.GetAttributeValue<DateTime?>(ExpiresOn)))
                throw new InvalidPluginExecutionException("Keep the original achievement and expiry. Add a new certification record for a renewal.");
        }

        private static bool IsDateOnly(DateTime? value) =>
            !value.HasValue || (value.Value.Year >= 1753 && value.Value.TimeOfDay == TimeSpan.Zero);
    }
}
