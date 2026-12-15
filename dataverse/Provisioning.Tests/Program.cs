using System;
using System.Reflection;
using Apsi.Dataverse;
using Microsoft.Xrm.Sdk;

var passed = 0;
Entity Assessment() => new Entity(AcademicInput.Table)
{
    ["shaunar_assessment"] = "Fictional submission",
    ["shaunar_module"] = "Fictional module",
};
void Check(Action<Entity> fields, bool accepted)
{
    var row = Assessment();
    fields(row);
    var valid = true;
    try { AcademicInput.Validate(row); }
    catch (InvalidPluginExecutionException) { valid = false; }
    if (accepted != valid) throw new Exception("Unexpected academic validation outcome.");
    passed++;
}

Check(_ => { }, true);
Check(row => { row[AcademicInput.Mark] = 0m; row[AcademicInput.MarkedOn] = new DateTime(2026, 12, 7); }, true);
Check(row => row[AcademicInput.Mark] = 0m, false);
Check(row => row[AcademicInput.MarkedOn] = new DateTime(2026, 12, 7), false);
Check(row => { row[AcademicInput.Mark] = 100.01m; row[AcademicInput.MarkedOn] = new DateTime(2026, 12, 7); }, false);
Check(row => { row[AcademicInput.Mark] = 61.234m; row[AcademicInput.MarkedOn] = new DateTime(2026, 12, 7); }, false);
Check(row => { row["shaunar_submissiondueon"] = new DateTime(2026, 12, 5); row["shaunar_submittedon"] = new DateTime(2026, 12, 7); }, true);
Check(row => row["shaunar_submittedon"] = new DateTime(2026, 12, 7, 1, 0, 0), false);
Check(row => row["shaunar_assessmentattempt"] = 0, false);
Check(row => row["shaunar_academicyear"] = "2026/28", false);
var first = Assessment();
var second = Assessment();
second["shaunar_assessment"] = "  FICTIONAL   Submission  ";
if (AcademicInput.Identity(first) != AcademicInput.Identity(second)) throw new Exception("Duplicate identity did not normalise.");
passed++;
foreach (var outcome in new[] { "valid", "late", "future-completed", "invalid-choice", "no-due" })
{
    var row = new Entity(MilestoneInput.Table)
    {
        ["shaunar_title"] = "Fictional milestone",
        ["shaunar_category"] = new OptionSetValue(outcome == "invalid-choice" ? 0 : 587780000),
    };
    if (outcome != "no-due") row["shaunar_dueon"] = new DateTime(2026, 12, 4);
    if (outcome == "late") row["shaunar_completedon"] = new DateTime(2026, 12, 6);
    if (outcome == "future-completed") row["shaunar_completedon"] = new DateTime(2026, 12, 8);
    var valid = true;
    try { MilestoneInput.Validate(row, new DateTime(2026, 12, 7)); }
    catch (InvalidPluginExecutionException) { valid = false; }
    if (valid != (outcome == "valid" || outcome == "late")) throw new Exception("Unexpected milestone validation result.");
    passed++;
}
var today = new DateTime(2028, 2, 29);
Entity Certification(int status = CertificationInput.Achieved) => new Entity(CertificationInput.Table)
{
    ["shaunar_certificationname"] = "Fictional cloud certification",
    ["shaunar_provider"] = "Fictional provider",
    [CertificationInput.Status] = new OptionSetValue(status),
};
void CheckCertification(Action<Entity> change, bool accepted, Entity? original = null, int status = CertificationInput.Achieved)
{
    var row = Certification(status);
    change(row);
    var valid = true;
    try
    {
        CertificationInput.Validate(row, today);
        CertificationInput.ValidateAchievement(row, original);
    }
    catch (InvalidPluginExecutionException) { valid = false; }
    if (valid != accepted) throw new Exception("Unexpected certification validation outcome.");
    passed++;
}

CheckCertification(row =>
{
    row[CertificationInput.AchievedOn] = today;
    row[CertificationInput.ExpiresOn] = today;
}, true);
CheckCertification(_ => { }, false);
CheckCertification(_ => { }, true, Certification());
CheckCertification(row => row[CertificationInput.AchievedOn] = today.AddDays(1), false);
CheckCertification(row =>
{
    row[CertificationInput.AchievedOn] = today;
    row[CertificationInput.ExpiresOn] = today.AddDays(-1);
}, false);
CheckCertification(row => row[CertificationInput.AchievedOn] = today.AddHours(1), false);
CheckCertification(row => row[CertificationInput.ExpiresOn] = today, false, status: CertificationInput.InProgress);
CheckCertification(row => row["shaunar_targetcompletiondate"] = today.AddDays(1), true, status: CertificationInput.Planned);
CheckCertification(_ => { }, false, status: 0);
var originalCertification = Certification();
originalCertification[CertificationInput.AchievedOn] = today.AddDays(-2);
originalCertification[CertificationInput.ExpiresOn] = today;
CheckCertification(row =>
{
    row[CertificationInput.AchievedOn] = today.AddDays(-2);
    row[CertificationInput.ExpiresOn] = today.AddYears(1);
}, false, originalCertification);
CheckCertification(_ => { }, false, originalCertification, CertificationInput.Planned);

foreach (var plugin in new IPlugin[] { new ProvisioningPlugin(), new AcademicWriteGuard(), new MilestoneWriteGuard(), new ProvisioningStateGuard(), new CertificationWriteGuard(), new SkillWriteGuard(), new ReviewProvisioningStep(), new ReviewWriteGuard() })
{
    var context = DispatchProxy.Create<IPluginExecutionContext, FakeContext>();
    try
    {
        plugin.Execute(new ContextOnlyProvider(context));
        throw new Exception("A non-transactional context was accepted.");
    }
    catch (InvalidPluginExecutionException) { passed++; }
}
var user = Guid.NewGuid();
var nativeRecord = Certification(CertificationInput.Planned);
VerifyCertificationGuard("Create", ProvisioningPlugin.CreateCertification, nativeRecord, null, true);
VerifyCertificationGuard("Create", ProvisioningPlugin.CreateMilestone, nativeRecord, null, false);
VerifyCertificationGuard("Update", ProvisioningPlugin.UpdateCertification,
    new Entity(CertificationInput.Table) { ["ownerid"] = new EntityReference("systemuser", Guid.NewGuid()) }, nativeRecord, false);
VerifyCertificationGuard("Update", ProvisioningPlugin.UpdateCertification,
    new Entity(CertificationInput.Table) { ["shaunar_provider"] = "Different provider" }, nativeRecord, true);

void VerifyCertificationGuard(string message, string parent, Entity target, Entity? before, bool accepted) =>
    VerifyGuard(new CertificationWriteGuard(), message, parent, target, before, accepted);

void VerifyGuard(IPlugin plugin, string message, string parent, Entity target, Entity? before, bool accepted)
{
    var context = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
    var parentContext = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
    var fake = (GuardContext)context;
    fake.Caller = user;
    fake.Message = message;
    fake.Parent = parentContext;
    fake.Input["Target"] = target;
    if (before != null) fake.Images["Before"] = before;
    ((GuardContext)parentContext).Caller = user;
    ((GuardContext)parentContext).Message = parent;
    var valid = true;
    try { plugin.Execute(new ContextOnlyProvider(context)); }
    catch (InvalidPluginExecutionException) { valid = false; }
    if (valid != accepted) throw new Exception("Unexpected write guard outcome.");
    passed++;
}

var catalogueSkill = new Entity(SkillInput.Catalogue)
{
    [SkillInput.Name] = "Example skill", [SkillInput.Reference] = "DEMO-S01",
    [SkillInput.Kind] = new OptionSetValue(587780000),
};
var skillGuard = new SkillWriteGuard();
VerifyGuard(skillGuard, "Create", ProvisioningPlugin.CreateSkill, catalogueSkill, null, true);
VerifyGuard(skillGuard, "Create", ProvisioningPlugin.AssignSkill, catalogueSkill, null, false);
VerifyGuard(skillGuard, "Update", ProvisioningPlugin.UpdateSkill,
    new Entity(SkillInput.Catalogue) { [SkillInput.Name] = "Updated skill" }, catalogueSkill, true);
VerifyGuard(skillGuard, "Update", ProvisioningPlugin.UpdateSkill,
    new Entity(SkillInput.Catalogue) { [SkillInput.Reference] = "CHANGED" }, catalogueSkill, false);
VerifyGuard(skillGuard, "Update", ProvisioningPlugin.UpdateSkill,
    new Entity(SkillInput.Catalogue) { [SkillInput.Kind] = new OptionSetValue(0) }, catalogueSkill, false);
var skillDay = MilestoneInput.UkToday();
var apprenticeshipSkill = new Entity(SkillInput.Assignment)
{
    [SkillInput.Skill] = new EntityReference(SkillInput.Catalogue, Guid.NewGuid()),
    ["shaunar_apprentice"] = new EntityReference("shaunar_apprentice", Guid.NewGuid()),
    ["ownerid"] = new EntityReference("systemuser", Guid.NewGuid()),
    [SkillInput.Label] = "Example skill", [SkillInput.Stage] = new OptionSetValue(587780001),
    [SkillInput.StageUpdatedOn] = skillDay,
};
VerifyGuard(skillGuard, "Create", ProvisioningPlugin.AssignSkill, apprenticeshipSkill, null, true);
var stageChange = new Entity(SkillInput.Assignment)
{
    [SkillInput.Stage] = new OptionSetValue(587780002), [SkillInput.StageUpdatedOn] = skillDay,
};
VerifyGuard(skillGuard, "Update", ProvisioningPlugin.UpdateApprenticeSkill, stageChange, apprenticeshipSkill, true);
stageChange[SkillInput.StageUpdatedOn] = skillDay.AddDays(-1);
VerifyGuard(skillGuard, "Update", ProvisioningPlugin.UpdateApprenticeSkill, stageChange, apprenticeshipSkill, false);
stageChange[SkillInput.StageUpdatedOn] = skillDay;
stageChange[SkillInput.Skill] = new EntityReference(SkillInput.Catalogue, Guid.NewGuid());
VerifyGuard(skillGuard, "Update", ProvisioningPlugin.UpdateApprenticeSkill, stageChange, apprenticeshipSkill, false);
apprenticeshipSkill[SkillInput.StageUpdatedOn] = skillDay.AddDays(-1);
if (SkillInput.UpdatedOn(apprenticeshipSkill, apprenticeshipSkill, skillDay) != skillDay.AddDays(-1))
    throw new Exception("An unchanged evidence stage overwrote the previous day.");
passed++;

var reviewer = Guid.NewGuid();
var nextManager = Guid.NewGuid();
var learner = Guid.NewGuid();
if (!ReviewInput.CanManage(false, true, reviewer, reviewer, learner, ReviewInput.ScheduleAction) ||
    ReviewInput.CanManage(false, true, reviewer, nextManager, learner, ReviewInput.CompleteAction) ||
    ReviewInput.CanManage(false, true, reviewer, reviewer, learner, ReviewInput.EditAction) ||
    ReviewInput.CanManage(false, false, reviewer, reviewer, learner, ReviewInput.ScheduleAction) ||
    ReviewInput.CanManage(true, false, learner, reviewer, learner, ReviewInput.EditAction))
    throw new Exception("Unexpected review authorisation.");
passed += 5;
if (!ReviewInput.AcceptsParameters(ReviewInput.RescheduleAction, new[] { "ReviewId", "ScheduledOn", "RequestId" }) ||
    ReviewInput.AcceptsParameters(ReviewInput.RescheduleAction, new[] { "ReviewId", "ScheduledOn", "Reviewer" }) ||
    ReviewInput.AcceptsParameters(ReviewInput.CompleteAction, new[] { "ReviewId", "CompletedOn", "ownerid" }) ||
    !ReviewInput.AcceptsParameters(ReviewInput.ReadAssignmentAction, new[] { "ApprenticeId" }) ||
    ReviewInput.AcceptsParameters(ReviewInput.ReadAssignmentAction, new[] { "ApprenticeId", "ManagerId" }))
    throw new Exception("Unexpected review request field authorisation.");
passed += 5;

var dateOfReview = new DateTime(2028, 2, 29);
var finishedReview = new Entity(ReviewInput.Table)
{
    [ReviewInput.Status] = new OptionSetValue(ReviewInput.CompleteChoice),
    [ReviewInput.Completed] = dateOfReview, [ReviewInput.Outcome] = new OptionSetValue(587780000),
    [ReviewInput.Next] = dateOfReview.AddDays(1),
};
ReviewInput.ValidateCompletion(finishedReview, dateOfReview);
passed++;
finishedReview[ReviewInput.Next] = dateOfReview;
try
{
    ReviewInput.ValidateCompletion(finishedReview, dateOfReview);
    throw new Exception("A same-day proposed next review was accepted.");
}
catch (InvalidPluginExecutionException) { passed++; }

var executor = Guid.NewGuid();
var datedReview = new Entity(ReviewInput.Table) { [ReviewInput.Scheduled] = dateOfReview };
VerifyDelegatedReview(ReviewInput.RescheduleAction, datedReview, executor, executor, true);
VerifyDelegatedReview(ReviewInput.RescheduleAction, datedReview, reviewer, executor, false);
VerifyDelegatedReview(ReviewInput.RescheduleAction, datedReview, executor, Guid.NewGuid(), false);
datedReview[ReviewInput.Reviewer] = "A reviewer cannot be provided for rescheduling";
VerifyDelegatedReview(ReviewInput.RescheduleAction, datedReview, executor, executor, false);
datedReview.Attributes.Remove(ReviewInput.Reviewer);
datedReview["shaunar_apprentice"] = new EntityReference("shaunar_apprentice", Guid.NewGuid());
VerifyDelegatedReview(ReviewInput.RescheduleAction, datedReview, executor, executor, false);

void VerifyDelegatedReview(string operation, Entity target, Guid childUser, Guid parentUser, bool accepted)
{
    var parent = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
    var parentData = (GuardContext)parent;
    parentData.Step = 40;
    parentData.Message = operation;
    parentData.Caller = reviewer;
    parentData.ExecutingUser = parentUser;
    var child = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
    var childData = (GuardContext)child;
    childData.Message = "Update";
    childData.Parent = parent;
    childData.Caller = reviewer;
    childData.ExecutingUser = childUser;
    childData.Input["Target"] = target;
    childData.Images["Before"] = new Entity(ReviewInput.Table) { [ReviewInput.Status] = new OptionSetValue(ReviewInput.ScheduledChoice) };
    var valid = true;
    try { new ReviewWriteGuard("", executor.ToString()).Execute(new ContextOnlyProvider(child)); }
    catch (InvalidPluginExecutionException) { valid = false; }
    if (valid != accepted) throw new Exception("Unexpected delegated review guard outcome.");
    passed++;
}

void SelfCheck(bool condition)
{
    if (!condition) throw new Exception("Unexpected native self-service contract result.");
    passed++;
}

var owner = Guid.NewGuid();
SelfCheck(SelfServiceInput.CanReview(reviewer, owner, reviewer, false, SelfServiceInput.Skill));
SelfCheck(!SelfServiceInput.CanReview(reviewer, owner, reviewer, false, SelfServiceInput.Certification));
SelfCheck(!SelfServiceInput.CanReview(reviewer, owner, Guid.NewGuid(), false, SelfServiceInput.Milestone));
SelfCheck(!SelfServiceInput.CanReview(owner, owner, owner, true, SelfServiceInput.Academic));
SelfCheck(SelfServiceInput.CanReview(reviewer, owner, null, true, SelfServiceInput.Academic));
SelfCheck(SelfServiceInput.CanDecide(SelfServiceInput.Submitted, SelfServiceInput.UnderReview));
SelfCheck(SelfServiceInput.CanDecide(SelfServiceInput.UnderReview, SelfServiceInput.Returned));
SelfCheck(!SelfServiceInput.CanDecide(SelfServiceInput.Approved, SelfServiceInput.Approved));
SelfCheck(!SelfServiceInput.CanDecide(SelfServiceInput.Draft, SelfServiceInput.Rejected));
SelfCheck(!SelfServiceInput.Accepts(SelfServiceInput.Profile, new[] { "OwnerId" }));
SelfCheck(!SelfServiceInput.Accepts(SelfServiceInput.Save, new[] { "Mark", "TargetId" }));
SelfCheck(SelfServiceInput.Accepts(SelfServiceInput.Queue, new[] { "ApprenticeId", "Page" }));
SelfCheck(SelfServiceInput.ValidLead("CertificationExpiryLeadDays", 30));
SelfCheck(!SelfServiceInput.ValidLead("DeadlineLeadDays", 30));
SelfCheck(!SelfServiceInput.ValidLead("UnrecognisedLeadDays", 7));
SelfCheck(SelfServiceWriteGuard.AllowsFields(SelfServiceInput.Decide, "Update", AcademicInput.Table, new[] { "shaunar_submittedon" }));
SelfCheck(!SelfServiceWriteGuard.AllowsFields(SelfServiceInput.Decide, "Update", AcademicInput.Table,
    new[] { "shaunar_submittedon", AcademicInput.Mark }));
SelfCheck(!SelfServiceWriteGuard.AllowsFields(SelfServiceInput.Decide, "Update", ReviewInput.Table, new[] { ReviewInput.Outcome }));
SelfCheck(!SelfServiceWriteGuard.AllowsFields(SelfServiceInput.Save, "Update", SelfServiceInput.Submission, new[] { "ownerid" }));
SelfCheck(!SelfServiceWriteGuard.AllowsFields(SelfServiceInput.SavePreferences, "Update", SelfServiceInput.Preference, new[] { "shaunar_user" }));
SelfCheck(!SelfServiceWriteGuard.AllowsFields(SelfServiceInput.Save, "Update", SelfServiceInput.History, new[] { "shaunar_snapshot" }));

void ContributionCheck(int type, ParameterCollection input, bool submit, bool accepted)
{
    var valid = true;
    try { SelfServiceInput.Contribution(input, type, submit, new DateTime(2026, 12, 13)); }
    catch (InvalidPluginExecutionException) { valid = false; }
    SelfCheck(valid == accepted);
}
ContributionCheck(SelfServiceInput.Academic, new ParameterCollection { ["ReportedOn"] = new DateTime(2026, 12, 10) }, true, true);
ContributionCheck(SelfServiceInput.Academic, new ParameterCollection { ["ReportedOn"] = new DateTime(2026, 12, 14) }, true, false);
ContributionCheck(SelfServiceInput.Certification, new ParameterCollection { ["Description"] = "Fictional certificate" }, true, false);
ContributionCheck(SelfServiceInput.Reflection, new ParameterCollection { ["ProposedGoals"] = "Fictional goal" }, false, true);
ContributionCheck(SelfServiceInput.Reflection, new ParameterCollection { ["ProposedGoals"] = "Fictional goal" }, true, false);
ContributionCheck(SelfServiceInput.Skill, new ParameterCollection { ["Description"] = "Fictional evidence", ["ProposedGoals"] = "Not a skill field" }, true, false);

var decisionParent = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
var decisionContext = (GuardContext)decisionParent;
decisionContext.Step = 40;
decisionContext.Message = SelfServiceInput.Decide;
decisionContext.ExecutingUser = executor;
decisionContext.Caller = reviewer;
var approvedWrite = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
var approvedContext = (GuardContext)approvedWrite;
approvedContext.Message = "Update";
approvedContext.Parent = decisionParent;
approvedContext.Caller = reviewer;
approvedContext.ExecutingUser = executor;
approvedContext.Table = AcademicInput.Table;
approvedContext.Input["Target"] = new Entity(AcademicInput.Table) { ["shaunar_submittedon"] = new DateTime(2026, 12, 10) };
SelfCheck(SelfServiceWriteGuard.AllowChild(approvedWrite, executor));
new AcademicWriteGuard("", executor.ToString()).Execute(new ContextOnlyProvider(approvedWrite));
passed++;
approvedContext.ExecutingUser = reviewer;
SelfCheck(!SelfServiceWriteGuard.AllowChild(approvedWrite, executor));
approvedContext.ExecutingUser = executor;
approvedContext.Caller = owner;
SelfCheck(!SelfServiceWriteGuard.AllowChild(approvedWrite, executor));

var onboardExecutor = Guid.NewGuid();
var onboardParent = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
var onboard = (GuardContext)onboardParent;
onboard.Step = 40;
onboard.Message = "Create";
onboard.Table = "shaunar_apprentice";
onboard.Id = Guid.NewGuid();
onboard.Caller = reviewer;
onboard.ExecutingUser = onboardExecutor;
onboard.Input["Target"] = new Entity(onboard.Table);
SelfCheck(ApprenticeOnboardingStep.IsOnboarding(onboardParent, onboardExecutor));
SelfCheck(!ApprenticeOnboardingStep.IsOnboarding(onboardParent, Guid.Empty));

var initialise = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
var initialiseData = (GuardContext)initialise;
initialiseData.Message = "Create";
initialiseData.Table = "shaunar_managerassignment";
initialiseData.Caller = reviewer;
initialiseData.ExecutingUser = onboardExecutor;
initialiseData.Parent = onboardParent;
var newAssignment = new Entity(initialiseData.Table)
{
    ["shaunar_name"] = "Fictional access team",
    ["shaunar_apprentice"] = new EntityReference(onboard.Table, onboard.Id),
    ["shaunar_accessteam"] = new EntityReference("team", onboard.Id),
    ["shaunar_assignmentgeneration"] = Guid.NewGuid().ToString("D"),
    ["shaunar_coordinationtoken"] = Guid.NewGuid().ToString("D"),
};
initialiseData.Input["Target"] = newAssignment;
SelfCheck(ApprenticeOnboardingStep.IsAssignmentCreate(initialise, onboardExecutor));
new ProvisioningStateGuard("", $"{Guid.NewGuid():D}|{Guid.NewGuid():D}|{onboardExecutor:D}").Execute(new ContextOnlyProvider(initialise));
passed++;
SelfCheck(!ApprenticeOnboardingStep.IsAssignmentCreate(initialise, reviewer));
newAssignment["shaunar_primarymanager"] = new EntityReference("systemuser", Guid.NewGuid());
SelfCheck(!ApprenticeOnboardingStep.IsAssignmentCreate(initialise, onboardExecutor));
newAssignment.Attributes.Remove("shaunar_primarymanager");
newAssignment["shaunar_accessteam"] = new EntityReference("team", Guid.NewGuid());
SelfCheck(!ApprenticeOnboardingStep.IsAssignmentCreate(initialise, onboardExecutor));
newAssignment["shaunar_accessteam"] = new EntityReference("team", onboard.Id);
initialiseData.Parent = null;
SelfCheck(!ApprenticeOnboardingStep.IsAssignmentCreate(initialise, onboardExecutor));
initialiseData.Parent = onboardParent;
onboard.Transaction = false;
SelfCheck(!ApprenticeOnboardingStep.IsAssignmentCreate(initialise, onboardExecutor));

var scopeId = Guid.NewGuid();
SelfCheck(ProvisioningPlugin.ParseAssignmentScope(scopeId.ToString("D")).Contains(scopeId));
foreach (var invalid in new[] { "", Guid.Empty.ToString("D"), $"{scopeId:D},{scopeId:D}", new string('a', 1480) })
{
    try
    {
        ProvisioningPlugin.ParseAssignmentScope(invalid);
        throw new Exception("An invalid assignment scope was accepted.");
    }
    catch (InvalidPluginExecutionException) { passed++; }
}
var readContext = DispatchProxy.Create<IPluginExecutionContext, GuardContext>();
var readData = (GuardContext)readContext;
readData.Step = 30;
readData.Message = ProvisioningPlugin.ReadAssignments;
readData.Caller = user;
readData.ExecutingUser = reviewer;
try
{
    new ProvisioningPlugin().Execute(new ReadContextProvider(readContext));
    throw new Exception("An impersonated assignment read was accepted.");
}
catch (InvalidPluginExecutionException) { passed++; }

Console.WriteLine($"Passed {passed} plug-in input and execution-context checks.");

public class FakeContext : DispatchProxy
{
    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) => targetMethod?.Name switch
    {
        "get_Mode" => 0,
        "get_Stage" => 20,
        "get_IsInTransaction" => false,
        "get_ParentContext" => null,
        "get_MessageName" => "",
        _ => throw new InvalidOperationException("Unexpected execution-context call."),
    };
}
public class GuardContext : DispatchProxy
{
    public int Step { get; set; } = 20;
    public Guid? ExecutingUser { get; set; }
    public Guid Caller { get; set; }
    public string Message { get; set; } = "";
    public string Table { get; set; } = "";
    public Guid Id { get; set; }
    public bool Transaction { get; set; } = true;
    public IPluginExecutionContext? Parent { get; set; }
    public ParameterCollection Input { get; } = new ParameterCollection();
    public EntityImageCollection Images { get; } = new EntityImageCollection();
    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) => targetMethod?.Name switch
    {
        "get_Mode" => 0,
        "get_Stage" => Step,
        "get_IsInTransaction" => Transaction,
        "get_ParentContext" => Parent,
        "get_UserId" => ExecutingUser ?? Caller,
        "get_InitiatingUserId" => Caller,
        "get_MessageName" => Message,
        "get_PrimaryEntityName" => Table,
        "get_PrimaryEntityId" => Id,
        "get_InputParameters" => Input,
        "get_PreEntityImages" => Images,
        _ => throw new InvalidOperationException("Unexpected guard context call."),
    };
}

internal sealed class ContextOnlyProvider : IServiceProvider
{
    private readonly IPluginExecutionContext context;
    internal ContextOnlyProvider(IPluginExecutionContext context) { this.context = context; }
    public object GetService(Type serviceType) => serviceType == typeof(IPluginExecutionContext)
        ? context : throw new InvalidOperationException("Non-transactional calls must not create a service.");
}

internal sealed class ReadContextProvider : IServiceProvider
{
    private readonly IPluginExecutionContext context;
    internal ReadContextProvider(IPluginExecutionContext context) { this.context = context; }
    public object GetService(Type serviceType) => serviceType == typeof(IPluginExecutionContext)
        ? context : serviceType == typeof(IOrganizationServiceFactory)
            ? DispatchProxy.Create<IOrganizationServiceFactory, FakeContext>()
            : throw new InvalidOperationException("Unexpected reader service request.");
}
