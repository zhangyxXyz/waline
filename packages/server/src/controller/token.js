const BaseRest = require('./rest.js');

// Profiles only need the 2FA status. Keep the secret and password on the server.
const profile = ({ password: _password, '2fa': secret, ...user }) =>
  secret === undefined ? user : { ...user, '2fa': Boolean(secret) };

module.exports = class extends BaseRest {
  getAction() {
    this.ctx.set('Cache-Control', 'private, no-store');
    const userInfo = profile(this.ctx.state.userInfo);

    // Admins get the storage type so the dashboard can show storage-specific
    // notices (like the LeanCloud shutdown warning) only where they apply.
    if (userInfo?.type === 'administrator') {
      return this.success({ ...userInfo, storage: this.config('storage') });
    }

    return this.success(userInfo);
  }

  postAction() {
    this.ctx.set('Cache-Control', 'private, no-store');
    return this.runCore(async (core, ctx) => ({
      ...profile(await core.auth.login(this.post(), ctx)),
      password: null,
    }));
  }

  deleteAction() {}
};
