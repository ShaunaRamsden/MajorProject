using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace Apsi.Dataverse
{
    internal static class SelfServiceInput
    {
        internal const string Profile = "shaunar_UpdateOwnPreferredName";
        internal const string Save = "shaunar_SaveOwnSubmission";
        internal const string Decide = "shaunar_DecideSubmission";
        internal const string Queue = "shaunar_ListReviewableSubmissions";
        internal const string GetPreferences = "shaunar_GetOwnNotificationPreferences";
        internal const string SavePreferences = "shaunar_SaveOwnNotificationPreferences";
        internal const string Submission = "shaunar_selfservicesubmission";
        internal const string History = "shaunar_selfservicesubmissionevent";
        internal const string Preference = "shaunar_usernotificationpreference";
        internal const string Kind = "shaunar_submissiontype";
        internal const string State = "shaunar_workflowstate";
        internal const string Slot = "shaunar_uniqueslot";
        internal const string TargetVersion = "shaunar_targetversion";
        internal const string ReportedOn = "shaunar_reportedon";
        internal const string Description = "shaunar_description";
        internal const string Feedback = "shaunar_feedback";
        internal const string PreferredName = "shaunar_preferredname";

        // Proposed values for the new choices. Preflight must match the installed metadata.
        internal const int Academic = 587781000, Milestone = 587781001, Certification = 587781002, Skill = 587781003, Reflection = 587781004;
        internal const int Draft = 587781010, Submitted = 587781011, UnderReview = 587781012,
            Approved = 587781013, Returned = 587781014, Rejected = 587781015;

        internal static readonly Dictionary<int, (string Table, string Lookup)> Targets = new Dictionary<int, (string, string)>
        {
            [Academic] = (AcademicInput.Table, "shaunar_academictarget"),
            [Milestone] = ("shaunar_apprenticemilestone", "shaunar_milestonetarget"),
            [Certification] = (CertificationInput.Table, "shaunar_certificationtarget"),
            [Skill] = (SkillInput.Assignment, "shaunar_skilltarget"),
            [Reflection] = (ReviewInput.Table, "shaunar_reviewtarget"),
        };

        internal static readonly Dictionary<string, string> TextFields = new Dictionary<string, string>
        {
            ["Description"] = Description,
            ["DiscussionPoints"] = "shaunar_discussionpoints",
            ["DevelopmentAchievements"] = "shaunar_developmentachievements",
            ["ChallengesAndSupport"] = "shaunar_challengesandsupport",
            ["ProposedGoals"] = "shaunar_proposedgoals",
        };

        internal static readonly Dictionary<string, string> Flags = new Dictionary<string, string>
        {
            ["DeadlineReminders"] = "shaunar_deadlinereminders",
            ["OverdueMilestones"] = "shaunar_overduemilestonenotices",
            ["CertificationTargets"] = "shaunar_certificationtargetreminders",
            ["CertificationExpiry"] = "shaunar_certificationexpiryreminders",
            ["ProgressReviews"] = "shaunar_reviewreminders",
            ["SubmissionUpdates"] = "shaunar_submissionupdates",
            ["Achievements"] = "shaunar_achievementnotices",
            ["ManagerEscalations"] = "shaunar_managerescalations",
        };

        internal static readonly Dictionary<string, (string Field, int Default)> LeadTimes = new Dictionary<string, (string, int)>
        {
            ["DeadlineLeadDays"] = ("shaunar_deadlineleaddays", 3),
            ["CertificationTargetLeadDays"] = ("shaunar_certificationtargetleaddays", 7),
            ["CertificationExpiryLeadDays"] = ("shaunar_certificationexpiryleaddays", 30),
            ["ReviewLeadDays"] = ("shaunar_reviewleaddays", 7),
        };

        internal static readonly string[] PayloadFields = TextFields.Values.Concat(new[] { ReportedOn }).ToArray();
        internal static readonly string[] PreferenceFields = Flags.Values.Concat(LeadTimes.Values.Select(value => value.Field)).ToArray();
        internal static readonly string[] SubmissionFields = PayloadFields.Concat(Targets.Values.Select(value => value.Lookup)).Concat(
            new[] { "shaunar_apprentice", Kind, State, Feedback, "shaunar_submittedutc", "shaunar_decidedutc" }).ToArray();

        internal static bool IsAction(string name) =>
            name == Profile || name == Save || name == Decide || name == Queue || name == GetPreferences || name == SavePreferences;

        internal static bool IsExecutor(IPluginExecutionContext context, Guid executor) =>
            IsAction(context.MessageName) && executor != Guid.Empty && context.UserId == executor &&
            context.InitiatingUserId != Guid.Empty && context.InitiatingUserId != executor &&
            context.Mode == 0 && context.Stage == 40 && context.IsInTransaction;

        internal static bool Accepts(string operation, IEnumerable<string> supplied)
        {
            var allowed = operation switch
            {
                Profile => new[] { "RequestId", "PreferredName", "ExpectedRowVersion" },
                Save => new[] { "RequestId", "SubmissionId", "SubmissionType", "TargetId", "Submit", "ExpectedRowVersion", "ReportedOn" }
                    .Concat(TextFields.Keys),
                Decide => new[] { "RequestId", "SubmissionId", "Decision", "Feedback", "ExpectedRowVersion", "ExpectedAssignmentGeneration" },
                Queue => new[] { "ApprenticeId", "Page" },
                GetPreferences => Array.Empty<string>(),
                SavePreferences => new[] { "RequestId", "ExpectedRowVersion" }.Concat(Flags.Keys).Concat(LeadTimes.Keys),
                _ => Array.Empty<string>(),
            };
            return IsAction(operation) && supplied.All(allowed.Contains);
        }

        internal static bool CanReview(Guid caller, Guid owner, Guid? manager, bool administrator, int kind) =>
            caller != Guid.Empty && caller != owner && Targets.ContainsKey(kind) &&
            (administrator || (manager == caller && (kind == Milestone || kind == Skill || kind == Reflection)));

        internal static bool CanDecide(int state, int decision) =>
            (state == Submitted || state == UnderReview) &&
            (decision == Approved || decision == Returned || decision == Rejected || (state == Submitted && decision == UnderReview));

        internal static bool ValidLead(string parameter, int days) =>
            LeadTimes.ContainsKey(parameter) &&
            (days == 1 || days == 3 || days == 7 || days == 14 || (days == 30 && parameter == "CertificationExpiryLeadDays"));

        internal static T Required<T>(ParameterCollection values, string key) =>
            values.TryGetValue(key, out var value) && value is T typed ? typed : throw Invalid("A required value is missing or invalid.");

        internal static string? Text(ParameterCollection values, string key, int maximum, bool required = false)
        {
            values.TryGetValue(key, out var raw);
            var value = (raw as string)?.Trim();
            if ((raw != null && !(raw is string)) || value?.Length > maximum || (required && string.IsNullOrWhiteSpace(value)))
                throw Invalid("A text value is missing or invalid.");
            return string.IsNullOrEmpty(value) ? null : value;
        }

        internal static Entity Contribution(ParameterCollection values, int kind, bool submit, DateTime today)
        {
            if (!Targets.ContainsKey(kind)) throw Invalid("Unknown contribution type.");
            var row = new Entity(Submission);
            var reported = values.TryGetValue("ReportedOn", out var raw) && raw != null
                ? raw is DateTime date ? date : throw Invalid("Enter a valid Date Only value.") : (DateTime?)null;
            if (reported.HasValue && (reported.Value.TimeOfDay != TimeSpan.Zero || reported.Value.Year < 1753 ||
                reported.Value > today || (kind != Academic && kind != Milestone && kind != Certification)))
                throw Invalid("The contribution date is unavailable or outside the accepted range.");
            if (submit && (kind == Academic || kind == Certification) && !reported.HasValue)
                throw Invalid("Enter the actual date before submitting.");
            row[ReportedOn] = reported;
            foreach (var mapping in TextFields)
            {
                var text = Text(values, mapping.Key, 2000, submit && mapping.Key == "Description" && kind != Academic);
                if (text != null && (kind == Academic || (kind != Reflection && mapping.Key != "Description")))
                    throw Invalid("This contribution type does not accept the supplied text field.");
                row[mapping.Value] = text;
            }
            return row;
        }

        internal static InvalidPluginExecutionException Invalid(string message) => new InvalidPluginExecutionException(message);
    }
}
