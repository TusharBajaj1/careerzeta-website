import { google } from "googleapis";

/**
 * Appends every Contact-page enquiry as a row to a Google Sheet, so the
 * sales team has a live, shareable log instead of digging through the
 * hello@ inbox. Reuses the same service account as the Drive sync — just
 * needs the Sheets scope and the sheet shared with it. Degrades to a
 * silent no-op when it isn't configured, exactly like lib/googleDrive.ts;
 * never throws, since a logging failure shouldn't block the enquiry email.
 */

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_ENQUIRY_SPREADSHEET_ID;

function isConfigured(): boolean {
  return !!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY && SPREADSHEET_ID);
}

function getSheetsClient() {
  // Same "\n" un-escaping as googleDrive.ts — Vercel env vars are single-line.
  const privateKey = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");

  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: privateKey,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  return google.sheets({ version: "v4", auth });
}

export type EnquiryRow = {
  name: string;
  email: string;
  mobile: string;
  interest: string;
  message: string;
};

/** Appends one row: Timestamp (IST), Name, Email, Mobile, Interested In, Message. */
export async function appendEnquiryRow(enquiry: EnquiryRow): Promise<boolean> {
  if (!isConfigured()) return false;

  try {
    const sheets = getSheetsClient();
    const timestamp = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: "Enquiries!A:F",
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[timestamp, enquiry.name, enquiry.email, enquiry.mobile, enquiry.interest, enquiry.message]],
      },
    });
    return true;
  } catch (err) {
    console.error("Appending enquiry to Google Sheet failed:", err);
    return false;
  }
}
