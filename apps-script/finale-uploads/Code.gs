/**
 * wHACKiest 2026 — finale payment screenshots
 *
 * Saves the payment screenshots that teams upload on /rsvp-offline-finale into one Drive folder,
 * and hands them back to the organisers' desk. It runs as the Google account that deploys it,
 * so no Google Cloud project or OAuth client is needed. Setup: README.md in this folder.
 *
 * Every request must carry the secret that setup() creates (kept in Script Properties, never in
 * this code); the website sends it from GOOGLE_DRIVE_SCRIPT_SECRET.
 */

const CONFIG = {
  /** the Drive folder for screenshots: the long ID from drive.google.com/drive/folders/<ID> */
  FOLDER_ID: '1EoqzFKvXjlpxCVTuaGcKsPP4_PyTYEp8',
  /** screenshots are capped at 4 MB by the website; this is a backstop */
  MAX_BYTES: 6 * 1024 * 1024,
};

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const secret = PropertiesService.getScriptProperties().getProperty('UPLOAD_SECRET');
    if (!secret || req.secret !== secret) return reply({ ok: false, error: 'unauthorized' });

    const folder = DriveApp.getFolderById(CONFIG.FOLDER_ID);
    switch (req.action) {
      case 'check':
        return reply({ ok: true, name: folder.getName() });

      case 'upload': {
        if (['image/png', 'image/jpeg', 'image/webp'].indexOf(req.mimeType) === -1) return reply({ ok: false, error: 'unsupported type' });
        const bytes = Utilities.base64Decode(req.data || '');
        if (!bytes.length || bytes.length > CONFIG.MAX_BYTES) return reply({ ok: false, error: 'bad size' });
        const file = folder.createFile(Utilities.newBlob(bytes, req.mimeType, String(req.name || 'screenshot').slice(0, 200)));
        if (req.description) file.setDescription(String(req.description).slice(0, 500));
        return reply({ ok: true, id: file.getId(), name: file.getName(), mimeType: file.getMimeType(), size: file.getSize(), webViewLink: file.getUrl() });
      }

      case 'download': {
        const file = DriveApp.getFileById(String(req.id || ''));
        // only ever hands back files from the screenshots folder
        const parents = file.getParents();
        let inside = false;
        while (parents.hasNext()) if (parents.next().getId() === CONFIG.FOLDER_ID) inside = true;
        if (!inside) return reply({ ok: false, error: 'not in the screenshots folder' });
        return reply({ ok: true, mimeType: file.getMimeType(), data: Utilities.base64Encode(file.getBlob().getBytes()) });
      }

      default:
        return reply({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return reply({ ok: false, error: String((err && err.message) || err) });
  }
}

/** opening the web app URL in a browser shows this, which confirms the deployment works */
function doGet() {
  return reply({ ok: true, service: 'wHACKiest finale uploads' });
}

/** Run once from the editor: grants Drive access, creates the secret and prints it. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('UPLOAD_SECRET');
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('UPLOAD_SECRET', secret);
  }
  Logger.log('Drive folder: ' + DriveApp.getFolderById(CONFIG.FOLDER_ID).getName());
  Logger.log('GOOGLE_DRIVE_SCRIPT_SECRET=' + secret);
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
