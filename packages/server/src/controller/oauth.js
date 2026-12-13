const { randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const dashboard = require('../service/dashboard-settings.js');
const validateRedirect = require('../utils/oauth-redirect.js');

module.exports = class OAuthController extends think.Controller {
  constructor(ctx) {
    super(ctx);
    this.modelInstance = this.getModel('Users');
  }

  async indexAction() {
    const { code, state, type, redirect: destination } = this.get();
    const { oauthUrl, secureDomains } = this.config();
    const redirect = destination
      ? validateRedirect(destination, { serverUrl: process.env.SERVER_URL, secureDomains })
      : undefined;
    if (destination && !redirect) return this.ctx.throw(400, 'Invalid OAuth redirect');
    if ([code, state].some((value) => value !== undefined && typeof value !== 'string')) {
      return this.ctx.throw(400, 'Invalid OAuth callback');
    }
    const current = this.ctx.state.userInfo;
    const binding = Boolean(current?.objectId);
    if (
      typeof type !== 'string' ||
      !this.ctx.state.oauthServices?.some((service) => service.name === type) ||
      !/^[a-z][a-z0-9_-]*$/u.test(type || '') ||
      !dashboard.provider(type, binding ? 'bind' : 'login')
    ) {
      return this.ctx.throw(403, this.locale('This sign-in method is disabled'));
    }

    if (!code) {
      const { serverURL } = this.ctx;
      const redirectUrl = think.buildUrl(`${serverURL}/api/oauth`, {
        redirect,
        type,
      });

      this.redirect(
        think.buildUrl(`${oauthUrl}/${type}`, {
          redirect: redirectUrl,
          state: this.ctx.state.token || '',
        }),
      );
      return;
    }

    /** User = { id, name, email, avatar,url }; */
    const params = { code, state };

    if (type === 'facebook') {
      const { serverURL } = this.ctx;
      const redirectUrl = think.buildUrl(`${serverURL}/api/oauth`, {
        redirect,
        type,
      });

      params.state = think.buildUrl(undefined, {
        redirect: redirectUrl,
        state: this.ctx.state.token || '',
      });
    }

    const user = await fetch(think.buildUrl(`${oauthUrl}/${type}`, params), {
      method: 'GET',
      redirect: 'error',
      headers: {
        'user-agent': '@waline',
      },
    }).then((resp) => resp.json());

    if (
      !((typeof user?.id === 'string' && user.id.length > 0) || Number.isSafeInteger(user?.id)) ||
      ['email', 'name', 'url', 'avatar'].some(
        (key) => user[key] !== undefined && typeof user[key] !== 'string',
      )
    ) {
      return this.fail('Invalid OAuth identity');
    }

    const socialId = String(user.id);
    const userBySocial = await this.modelInstance.select({ [type]: socialId });

    // when the social account has been linked, then redirect to this linked account profile page. It may be current account or another.
    // If it's another account, user should unlink the social type in that account and then link it.
    if (!think.isEmpty(userBySocial)) {
      if (userBySocial[0].type === 'banned') return this.ctx.throw(403);
      if (binding && String(current.objectId) !== String(userBySocial[0].objectId)) {
        return this.ctx.throw(409);
      }
      const token = jwt.sign(String(userBySocial[0].objectId), this.config('jwtKey'));

      if (redirect) {
        this.redirect(think.buildUrl(redirect, { token }));
        return;
      }

      return this.success();
    }

    // when login user link social type, then update data
    if (!think.isEmpty(current)) {
      const updateData = { [type]: socialId };

      if (!current.avatar && user.avatar) {
        updateData.avatar = user.avatar;
      }

      await this.modelInstance.update(updateData, {
        objectId: current.objectId,
      });

      this.redirect('/ui/profile');
      return;
    }

    // when user has not login, then we create account by the social type!
    if (!dashboard.auth().registration) {
      return this.ctx.throw(403, this.locale('Registration is closed'));
    }
    const count = await this.modelInstance.count();
    const data = {
      display_name: user.name,
      email: user.email,
      url: user.url,
      avatar: user.avatar,
      [type]: socialId,
      password: this.hashPassword(randomBytes(32).toString('hex')),
      type: think.isEmpty(count) ? 'administrator' : 'guest',
    };

    const cmtUser = await this.modelInstance.add(data);

    if (!redirect) {
      return this.success();
    }

    // and then generate token!
    const token = jwt.sign(String(cmtUser.objectId), this.config('jwtKey'));

    this.redirect(think.buildUrl(redirect, { token }));
  }
};
