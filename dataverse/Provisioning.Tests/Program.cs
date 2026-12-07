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

foreach (var plugin in new IPlugin[] { new ProvisioningPlugin(), new AcademicWriteGuard(), new MilestoneWriteGuard(), new ProvisioningStateGuard(), new CertificationWriteGuard() })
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

void VerifyCertificationGuard(string message, string parent, Entity target, Entity? before, bool accepted)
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
    try { new CertificationWriteGuard().Execute(new ContextOnlyProvider(context)); }
    catch (InvalidPluginExecutionException) { valid = false; }
    if (valid != accepted) throw new Exception("Unexpected certification guard outcome.");
    passed++;
}

Console.WriteLine($"Passed {passed} plug-in input and execution-context checks.");

public class FakeContext : DispatchProxy
{
    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) => targetMethod?.Name switch
    {
        "get_Mode" => 0,
        "get_Stage" => 20,
        "get_IsInTransaction" => false,
        "get_ParentContext" => null,
        _ => throw new InvalidOperationException("Unexpected execution-context call."),
    };
}
public class GuardContext : DispatchProxy
{
    public Guid Caller { get; set; }
    public string Message { get; set; } = "";
    public IPluginExecutionContext? Parent { get; set; }
    public ParameterCollection Input { get; } = new ParameterCollection();
    public EntityImageCollection Images { get; } = new EntityImageCollection();
    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) => targetMethod?.Name switch
    {
        "get_Mode" => 0,
        "get_Stage" => 20,
        "get_IsInTransaction" => true,
        "get_ParentContext" => Parent,
        "get_UserId" or "get_InitiatingUserId" => Caller,
        "get_MessageName" => Message,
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
