using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;

namespace Apsi.Dataverse
{
    internal static class ReviewInput
    {
        internal const string Table = "shaunar_apprenticereview";
        internal const string Title = "shaunar_title";
        internal const string Reviewer = "shaunar_reviewerdisplayname";
        internal const string ReviewerUser = "shaunar_revieweruser";
        internal const string Scheduled = "shaunar_scheduledon";
        internal const string Status = "shaunar_reviewstatus";
        internal const string Completed = "shaunar_completedon";
        internal const string Outcome = "shaunar_reviewoutcome";
        internal const string Next = "shaunar_nextreviewdate";
        internal const int ScheduledChoice = 587780000;
        internal const int CompleteChoice = 587780001;
        internal const string ScheduleAction = "shaunar_ScheduleProgressReview";
        internal const string EditAction = "shaunar_EditProgressReview";
        internal const string RescheduleAction = "shaunar_RescheduleProgressReview";
        internal const string CompleteAction = "shaunar_CompleteProgressReview";
        internal const string ReadAssignmentAction = "shaunar_GetReviewAssignment";

        internal static bool IsAction(string name) =>
            name == ScheduleAction || name == EditAction || name == RescheduleAction || name == CompleteAction;

        internal static bool IsExecutor(IPluginExecutionContext context, Guid user) =>
            user != Guid.Empty && context.UserId == user && context.InitiatingUserId != Guid.Empty &&
            context.InitiatingUserId != user && context.Stage == 40 && context.Mode == 0 &&
            context.IsInTransaction && (IsAction(context.MessageName) || context.MessageName == ReadAssignmentAction);

        internal static bool IsChild(IPluginExecutionContext context, Guid executor) =>
            context.IsInTransaction && context.Stage == 20 && context.Mode == 0 &&
            context.UserId == executor && context.ParentContext != null &&
            context.ParentContext.InitiatingUserId == context.InitiatingUserId &&
            IsAction(context.ParentContext.MessageName) && IsExecutor(context.ParentContext, executor);

        internal static IReadOnlyCollection<string> Fields(string operation) => operation switch
        {
            ScheduleAction => new[] { Title, Reviewer, ReviewerUser, Scheduled, Status, "shaunar_apprentice", "ownerid" },
            EditAction => new[] { Title, Reviewer, ReviewerUser, Scheduled },
            RescheduleAction => new[] { Scheduled },
            CompleteAction => new[] { Status, Completed, Outcome, Next },
            _ => Array.Empty<string>(),
        };

        internal static readonly string[] RecordFields = { Title, Reviewer, ReviewerUser, Scheduled, Status, Completed, Outcome, Next };

        internal static bool AcceptsParameters(string operation, IEnumerable<string> supplied)
        {
            if (operation == ReadAssignmentAction) return supplied.All(key => key == "ApprenticeId");
            var fields = operation switch
            {
                ScheduleAction => new[] { "ApprenticeId", "Title", "Reviewer", "ScheduledOn" },
                EditAction => new[] { "ReviewId", "ExpectedRowVersion", "Title", "Reviewer", "ScheduledOn" },
                RescheduleAction => new[] { "ReviewId", "ExpectedRowVersion", "ScheduledOn" },
                CompleteAction => new[] { "ReviewId", "ExpectedRowVersion", "CompletedOn", "Outcome", "NextReviewOn" },
                _ => Array.Empty<string>(),
            };
            return IsAction(operation) && supplied.All(key => key == "RequestId" || key == "ExpectedAssignmentGeneration" || fields.Contains(key));
        }

        internal static void ValidateSchedule(Entity row, bool requireIdentity)
        {
            if (!DateOnly(row.GetAttributeValue<DateTime?>(Scheduled)))
                throw Invalid("Enter a valid scheduled date.");
            if (!requireIdentity) return;
            var title = row.GetAttributeValue<string>(Title);
            var reviewer = row.GetAttributeValue<string>(Reviewer);
            if (string.IsNullOrWhiteSpace(title) || title!.Length > 200 ||
                string.IsNullOrWhiteSpace(reviewer) || reviewer!.Length > 150)
                throw Invalid("Enter a valid review title and reviewer name.");
        }

        internal static void ValidateCompletion(Entity row, DateTime today)
        {
            var completed = row.GetAttributeValue<DateTime?>(Completed);
            var next = row.GetAttributeValue<DateTime?>(Next);
            var outcome = row.GetAttributeValue<OptionSetValue>(Outcome)?.Value;
            if (!DateOnly(completed) || completed > today)
                throw Invalid("Enter a completion date on or before today.");
            if (next.HasValue && (!DateOnly(next) || next <= completed))
                throw Invalid("Enter a next review date after completion.");
            if (outcome.HasValue && outcome.Value != 587780000 && outcome.Value != 587780001)
                throw Invalid("Select a valid review outcome.");
        }

        internal static bool CanManage(bool administrator, bool eligibleManager, Guid caller, Guid? assignedManager, Guid owner, string operation) =>
            caller != Guid.Empty && caller != owner &&
            (administrator || (eligibleManager && assignedManager == caller && operation != EditAction));

        private static bool DateOnly(DateTime? value) =>
            value.HasValue && value.Value.Year >= 1753 && value.Value.TimeOfDay == TimeSpan.Zero;

        private static InvalidPluginExecutionException Invalid(string message) => new InvalidPluginExecutionException(message);
    }
}
