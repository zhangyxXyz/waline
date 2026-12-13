const BaseRest = require('./rest.js');
const dashboard = require('../service/dashboard-settings.js');
const badgeColors = require('../service/badge-colors.js');

const formatUser = ({ password: _password, '2fa': _secret, ...user }) => ({
  ...user,
  labelColors: badgeColors.read(user.objectId, user.label),
});

module.exports = class UserController extends BaseRest {
  getAction() {
    this.ctx.set('Cache-Control', 'private, no-store');
    const input = this.get();
    const admin = this.ctx.state.userInfo?.type === 'administrator';

    if (!admin && !dashboard.allowed(this.ctx.state.userInfo)) return this.success([]);

    return this.runCore(
      async (core, ctx) => {
        if (!admin) return core.user.list(input, ctx);
        if (input.email) {
          const user = await core.user.get(input, ctx);
          return user && formatUser(user);
        }

        const users = await core.user.list(input, ctx);
        return { ...users, data: users.data.map(formatUser) };
      },
      { publicOnly: !admin },
    );
  }

  async postAction() {
    const registration = dashboard.auth();
    if (!registration.registration || !registration.email) {
      return this.ctx.throw(403, this.locale('Registration is closed'));
    }

    return this.runCore(
      (core, ctx) => core.user.register(this.post('display_name,email,url,password'), ctx),
      { registration: true },
    );
  }

  async putAction() {
    const data = this.post();
    const { label, labelColors } = data;
    const { userInfo, oauthServices } = this.ctx.state;
    if (label !== undefined || labelColors !== undefined) {
      if (userInfo.type !== 'administrator') return this.ctx.throw(403);
      if (typeof label !== 'string' || label.length > 100) return this.ctx.throw(400);
      if (labelColors !== undefined) badgeColors.validate(labelColors);
    }

    // Only OAuth may create a binding and only the 2FA endpoint may verify a secret.
    for (const { name } of oauthServices) {
      if (data[name] !== undefined && data[name] !== '') return this.ctx.throw(403);
    }
    if (data['2fa'] !== undefined && data['2fa'] !== '') return this.ctx.throw(403);
    if (data.password !== undefined && !data.password) return this.ctx.throw(400);

    return this.runCore(async (core, ctx) => {
      await core.user.update({ objectId: this.id || undefined, data }, ctx);
      if (labelColors !== undefined || label === '') {
        badgeColors.save(this.id || userInfo.objectId, label, labelColors ?? {});
      }
    });
  }

  deleteAction() {
    return this.runCore((core, ctx) => core.user.remove({ objectId: this.id }, ctx));
  }
};
