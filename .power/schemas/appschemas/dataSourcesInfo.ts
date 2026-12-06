/*!
 * Copyright (C) Microsoft Corporation. All rights reserved.
 * This file is auto-generated. Do not modify it manually.
 * Changes to this file may be overwritten.
 */

export const dataSourcesInfo = {
  "retrievesharedprincipalsandaccess": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "RetrieveSharedPrincipalsAndAccess": {
        "path": "/api/data/v9.2/RetrieveSharedPrincipalsAndAccess",
        "method": "GET",
        "parameters": [
          {
            "name": "Target",
            "in": "query",
            "required": true,
            "type": "object"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "retrieveuserprivileges": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "RetrieveUserPrivileges": {
        "path": "/api/data/v9.2/systemusers({id})/Microsoft.Dynamics.CRM.RetrieveUserPrivileges",
        "method": "GET",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "type": "string",
            "format": "guid"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "shaunar_academicassessmentrecords": {
    "tableId": "",
    "version": "",
    "primaryKey": "shaunar_academicassessmentrecordid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "shaunar_apprenticemilestones": {
    "tableId": "",
    "version": "",
    "primaryKey": "shaunar_apprenticemilestoneid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "shaunar_apprenticereviews": {
    "tableId": "",
    "version": "",
    "primaryKey": "shaunar_apprenticereviewid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "shaunar_apprentices": {
    "tableId": "",
    "version": "",
    "primaryKey": "shaunar_apprenticeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "shaunar_apprenticeskills": {
    "tableId": "",
    "version": "",
    "primaryKey": "shaunar_apprenticeskillid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "shaunar_certificationrecords": {
    "tableId": "",
    "version": "",
    "primaryKey": "shaunar_certificationrecordid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "shaunar_skills": {
    "tableId": "",
    "version": "",
    "primaryKey": "shaunar_skillid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "systemusers": {
    "tableId": "",
    "version": "",
    "primaryKey": "systemuserid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "whoami": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "WhoAmI": {
        "path": "/api/data/v9.2/WhoAmI",
        "method": "GET",
        "parameters": [],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  }
};
