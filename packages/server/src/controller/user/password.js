const jwt = require('jsonwebtoken');

const BaseRest = require('../rest.js');
const smtpSettings = require('../../service/smtp-settings.js');

module.exports = class extends BaseRest {
  async putAction() {
    const { SITE_NAME, SERVER_URL } = process.env;
    const hasMailService = smtpSettings.enabled();

    if (!hasMailService) {
      return this.fail();
    }

    // Only a configured origin may receive a reset token. Never use the request Host.
    let base;
    try {
      base = new URL(SERVER_URL);
      if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
        return this.fail('SERVER_URL_REQUIRED');
      }
    } catch {
      return this.fail('SERVER_URL_REQUIRED');
    }
    base.hash = '';
    base.search = '';
    const { email } = this.post();
    const userModel = this.getModel('Users');
    const user = await userModel.select({ email });

    if (think.isEmpty(user) || user[0].type === 'banned') {
      return this.fail();
    }

    const notify = this.service('notify', this);
    const token = jwt.sign(user[0].objectId, this.config('jwtKey'));
    const profileUrl = `${base.href.replace(/\/$/u, '')}/ui/profile?token=${encodeURIComponent(token)}`;

    await notify.transporter.sendMail({
      from: smtpSettings.from(),
      to: user[0].email,
      subject: this.locale('[{{name | safe}}] Reset Password', {
        name: SITE_NAME || 'Waline',
      }),
      html: this.locale(
        'Please click <a href="{{url}}">{{url}}</a> to login and change your password as soon as possible!',
        { url: profileUrl },
      ),
    });

    return this.success();
  }
};
