using System;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace Apsi.Dataverse
{
    public sealed partial class ProvisioningPlugin
    {
        internal static void InitialiseNewApprentice(IPluginExecutionContext context, IOrganizationService service)
        {
            var caller = context.InitiatingUserId;
            if (!HasGlobalPrivileges(service, caller, new[] { "prvWriteshaunar_Apprentice",
                "prvAssignshaunar_Apprentice", "prvShareshaunar_Apprentice" }))
                throw Refuse("An authorised APSI onboarding administrator is required.");

            var profile = service.Retrieve(Apprentice, context.PrimaryEntityId,
                new ColumnSet("ownerid", "shaunar_dataverseuser", "statecode", "owningbusinessunit"));
            var owner = profile.GetAttributeValue<EntityReference>("ownerid");
            var unit = profile.GetAttributeValue<EntityReference>("owningbusinessunit");
            if (owner == null || unit?.LogicalName != "businessunit" || unit.Id == Guid.Empty)
                throw Refuse("The apprentice owner and business unit could not be verified.");
            RequireProfileOwner(profile, owner.Id);
            EnsureEnabled(service, owner.Id, false);
            RequireRights(service, owner.Id, profile.ToEntityReference(), AccessRights.ReadAccess);

            var assignment = FindOne(service, Assignment, Apprentice, profile.Id);
            if (assignment != null)
            {
                VerifyOnboarding(service, profile, unit, assignment);
                return;
            }

            // A fixed primary GUID plus both assignment keys make competing initialisations fail closed.
            // Every operation joins the profile Create transaction, including the team and Read share.
            var label = "APSI apprentice access " + profile.Id.ToString("D");
            var teamId = service.Create(new Entity("team", profile.Id)
            {
                ["name"] = label,
                ["teamtype"] = new OptionSetValue(1),
                ["businessunitid"] = unit,
            });
            if (teamId != profile.Id) throw Refuse("The new access team identity could not be verified.");
            var team = new EntityReference("team", teamId);

            service.Create(new Entity(Assignment)
            {
                ["shaunar_name"] = label,
                [Apprentice] = profile.ToEntityReference(),
                [Team] = team,
                [Generation] = Guid.NewGuid().ToString("D"),
                ["shaunar_coordinationtoken"] = Guid.NewGuid().ToString("D"),
            });
            service.Execute(new GrantAccessRequest
            {
                Target = profile.ToEntityReference(),
                PrincipalAccess = new PrincipalAccess { Principal = team, AccessMask = AccessRights.ReadAccess },
            });

            assignment = FindOne(service, Assignment, Apprentice, profile.Id)
                ?? throw Refuse("The new assignment could not be verified.");
            VerifyOnboarding(service, profile, unit, assignment);
        }

        private static void VerifyOnboarding(IOrganizationService service, Entity profile, EntityReference unit, Entity assignment)
        {
            if (assignment.GetAttributeValue<EntityReference>(Manager) != null ||
                !Guid.TryParseExact(assignment.GetAttributeValue<string>(Generation), "D", out var generation) ||
                generation == Guid.Empty ||
                !Guid.TryParseExact(assignment.GetAttributeValue<string>("shaunar_coordinationtoken"), "D", out var token) ||
                token == Guid.Empty || assignment.GetAttributeValue<EntityReference>(Team)?.Id != profile.Id)
                throw Refuse("The initial unassigned state could not be verified.");

            var team = VerifiedTeam(service, assignment, null);
            var savedTeam = service.Retrieve("team", team.Id, new ColumnSet("businessunitid"));
            if (!References(savedTeam, "businessunitid", unit.LogicalName, unit.Id))
                throw Refuse("The dedicated access team business unit could not be verified.");
            VerifyManagedShare(service, profile.ToEntityReference(), team.Id);
        }
    }
}
