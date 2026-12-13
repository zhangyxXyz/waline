const BaseRest = require('../rest.js');
const smtpSettings = require('../../service/smtp-settings.js');

module.exports = class extends BaseRest {
  putAction() {
    if (!smtpSettings.enabled()) return this.fail();

    return this.runCore((core, ctx) =>
      core.auth.requestPasswordReset({ email: this.post('email') }, ctx),
    );
  }
};
