const dashboardSettings = require('../service/dashboard-settings.js');

const scriptValue = (value) => JSON.stringify(value ?? null).replaceAll('<', String.raw`\u003c`);
// oxlint-disable-next-line func-names
module.exports = function () {
  return (ctx) => {
    ctx.type = 'html';
    ctx.body = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Waline Management System</title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
  </head>
  <body>
    <script>
    window.SECURE_DOMAINS = ${scriptValue(think.config('secureDomains'))};
    window.SITE_URL = ${scriptValue(process.env.SITE_URL)};
    window.SITE_NAME = ${scriptValue(process.env.SITE_NAME)};
    window.WALINE_STORAGE = ${scriptValue(think.config('storage'))};
    window.recaptchaV3Key = ${scriptValue(process.env.RECAPTCHA_V3_KEY)};
    window.turnstileKey = ${scriptValue(process.env.TURNSTILE_KEY)};
    window.oauthServices = ${scriptValue(ctx.state.oauthServices || [])};
    window.authSettings = ${scriptValue(dashboardSettings.auth())};
    window.serverURL = ${scriptValue(`${ctx.serverURL}/api/`)};
    </script>
    <script type="module" src="${
      process.env.WALINE_ADMIN_MODULE_ASSET_URL || '//unpkg.com/@waline/admin'
    }"></script>
  </body>
</html>`;
  };
};
