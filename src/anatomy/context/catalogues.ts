// src/anatomy/context/catalogues.ts
// The two fixed lists the map may quote from besides the org itself. Both are short on purpose:
// an entry is here only when a domain or an app name means one thing to everyone. A host that is
// not listed is shown by its domain, in the readout only; an app that is not listed keeps the
// name the org holds for it. Nothing is guessed from a partial match.

/** Domain suffix → the system it belongs to. Longest matching suffix wins. */
export const SYSTEM_CATALOGUE: ReadonlyArray<{ suffix: string; kind: string }> = [
  { suffix: 'cloudhub.io', kind: 'MuleSoft CloudHub' },
  { suffix: 'anypoint.mulesoft.com', kind: 'MuleSoft Anypoint' },
  { suffix: 'sharepoint.com', kind: 'Microsoft SharePoint' },
  { suffix: 'graph.microsoft.com', kind: 'Microsoft Graph' },
  { suffix: 'office365.com', kind: 'Microsoft 365' },
  { suffix: 'outlook.office.com', kind: 'Microsoft 365' },
  { suffix: 'slack.com', kind: 'Slack' },
  { suffix: 'amazonaws.com', kind: 'AWS' },
  { suffix: 'azurewebsites.net', kind: 'Azure App Service' },
  { suffix: 'azure-api.net', kind: 'Azure API Management' },
  { suffix: 'googleapis.com', kind: 'Google APIs' },
  { suffix: 'salesforce.com', kind: 'Salesforce' },
  { suffix: 'force.com', kind: 'Salesforce' },
  { suffix: 'docusign.net', kind: 'DocuSign' },
  { suffix: 'twilio.com', kind: 'Twilio' },
  { suffix: 'stripe.com', kind: 'Stripe' },
];

/** The system a host belongs to, when its domain is catalogued. Matches at a label boundary only. */
export function systemKindFor(host: string): string | null {
  const h = host.trim().toLowerCase().replace(/\.$/, '');
  let best: { suffix: string; kind: string } | null = null;
  for (const entry of SYSTEM_CATALOGUE) {
    const hit = h === entry.suffix || h.endsWith(`.${entry.suffix}`);
    if (hit && (best === null || entry.suffix.length > best.suffix.length)) best = entry;
  }
  return best?.kind ?? null;
}

/**
 * Connected Apps Salesforce itself provides, by the exact name the org holds for them. These are
 * real callers, but they are tools rather than the org's own integrations, so the map groups them
 * instead of letting them bury the integrations a reader came to see.
 */
export const SALESFORCE_APPS: ReadonlyMap<string, string> = new Map([
  ['Salesforce CLI', 'Salesforce developer tool'],
  ['Workbench', 'Salesforce developer tool'],
  ['Dataloader Partner', 'Salesforce developer tool'],
  ['Dataloader Bulk', 'Salesforce developer tool'],
  ['SalesforceDX Namespace Registry', 'Salesforce developer tool'],
  ['SalesforceA', 'Salesforce admin app'],
  ['Salesforce for Outlook', 'Salesforce product'],
  ['Salesforce Files', 'Salesforce product'],
  ['Chatter Desktop', 'Salesforce product'],
  ['Salesforce for iOS', 'Salesforce mobile app'],
  ['Salesforce for Android', 'Salesforce mobile app'],
  ['Salesforce1 for iOS', 'Salesforce mobile app'],
  ['Salesforce1/Chatter for Android', 'Salesforce mobile app'],
  ['Salesforce Touch', 'Salesforce mobile app'],
  ['Salesforce Mobile Dashboards', 'Salesforce mobile app'],
  ['Chatter Mobile for BlackBerry', 'Salesforce mobile app'],
]);
