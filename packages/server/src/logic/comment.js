const Base = require('./base.js');
const { canRead, isPrivate, same } = require('../service/comment-privacy.js');

module.exports = class CommentLogic extends Base {
  checkAdmin() {
    const { userInfo } = this.ctx.state;

    if (think.isEmpty(userInfo)) {
      return this.ctx.throw(401);
    }

    if (userInfo.type !== 'administrator') {
      return this.ctx.throw(403);
    }
  }

  getAction() {
    const { type, path } = this.get();
    const isAllowedGet = type !== 'list' || path;

    if (!isAllowedGet) {
      this.checkAdmin();
    }

    switch (type) {
      case 'statistics-comments': {
        const { author, url } = this.get();
        if (author && url) return this.ctx.throw(400);
        this.rules = {
          author: { string: true, regexp: /^[a-f0-9]{56,2048}$/u },
          url: { string: true, length: { max: 2048 } },
          page: { int: { min: 1, max: 5000 }, default: 1 },
          pageSize: { int: { min: 1, max: 50 }, default: 20 },
        };
        break;
      }
      case 'image-upload':
      case 'statistics':
      case 'visibility':
      case 'service-status': {
        return;
      }
      case 'level-settings':
      case 'region-database':
      case 'region-settings': {
        this.checkAdmin();
        break;
      }
      case 'region-audit': {
        this.checkAdmin();
        this.rules = {
          page: { int: { min: 1 }, default: 1 },
        };
        break;
      }
      case 'recent': {
        this.rules = {
          count: {
            int: { min: 1, max: 50 },
            default: 10,
          },
        };
        break;
      }

      case 'count': {
        this.rules = {
          url: {
            array: true,
          },
        };
        break;
      }

      case 'list': {
        const { userInfo } = this.ctx.state;

        if (userInfo.type !== 'administrator') {
          return this.fail();
        }

        this.rules = {
          page: {
            int: { min: 1 },
            default: 1,
          },
          pageSize: {
            int: { min: 1, max: 100 },
            default: 10,
          },
        };
        break;
      }

      default: {
        this.rules = {
          path: {
            string: true,
            required: true,
          },
          page: {
            int: { min: 1 },
            default: 1,
          },
          pageSize: {
            int: { min: 1, max: 100 },
            default: 10,
          },
          sortBy: {
            in: ['insertedAt_desc', 'insertedAt_asc', 'like_desc'],
            default: 'insertedAt_desc',
          },
        };
        break;
      }
    }
  }

  async postAction() {
    if (this.get('type') === 'region-database-update') {
      this.checkAdmin();
      return;
    }
    const input = this.post();
    for (const field of ['link', 'mail', 'nick', 'ua', 'at']) {
      if (input[field] !== undefined && typeof input[field] !== 'string') {
        return this.ctx.throw(400, 'Invalid comment metadata');
      }
    }
    const { LOGIN } = process.env;
    const { userInfo } = this.ctx.state;

    this.rules = {
      url: {
        string: true,
        required: true,
      },
      comment: {
        string: true,
        required: true,
      },
    };

    if (!think.isEmpty(userInfo)) {
      return;
    }

    if (LOGIN === 'force') {
      return this.ctx.throw(401);
    }

    return this.useCaptchaCheck();
  }

  async putAction() {
    if (['level-settings', 'region-settings', 'region-database'].includes(this.get('type'))) {
      this.checkAdmin();
      return;
    }
    const { userInfo } = this.ctx.state;
    const data = this.post();
    if (data.comment !== undefined && (typeof data.comment !== 'string' || !data.comment)) {
      return this.ctx.throw(400, 'Invalid comment');
    }
    if (data.like !== undefined && typeof data.like !== 'boolean' && !Number.isFinite(data.like)) {
      return this.ctx.throw(400, 'Invalid like');
    }
    const immutable = [
      'visibility_source',
      'private_user_a',
      'private_user_b',
      'user_id',
      'pid',
      'rid',
      'url',
      'objectId',
      'id',
    ];
    if (immutable.some((key) => key in data)) {
      return this.ctx.throw(400, 'Comment ownership and visibility are immutable');
    }
    const [target] = await this.getModel('Comment').select({ objectId: this.id });
    if (!target || !canRead(userInfo, target)) return this.ctx.throw(404);

    // 1. like action
    if (think.isBoolean(data.like) && Object.keys(data).toString() === 'like') {
      if (
        ['waiting', 'spam'].includes(target.status) &&
        userInfo.type !== 'administrator' &&
        !same(target.user_id, userInfo.objectId)
      ) {
        return this.ctx.throw(404);
      }
      if (isPrivate(target) && think.isEmpty(userInfo)) return this.ctx.throw(401);
      return;
    }

    if (think.isEmpty(userInfo)) {
      return this.ctx.throw(401);
    }

    // 2. administrator
    if (userInfo.type === 'administrator') {
      return;
    }

    // 3. comment author modify comment content
    const modelInstance = this.getModel('Comment');
    const commentData = await modelInstance.select({
      user_id: userInfo.objectId,
      objectId: this.id,
    });

    if (!think.isEmpty(commentData)) {
      return;
    }

    return this.ctx.throw(403);
  }

  async deleteAction() {
    const { userInfo } = this.ctx.state;

    if (think.isEmpty(userInfo)) {
      return this.ctx.throw(401);
    }

    if (userInfo.type === 'administrator') {
      return;
    }

    const modelInstance = this.getModel('Comment');
    const commentData = await modelInstance.select({
      user_id: userInfo.objectId,
      objectId: this.id,
    });

    if (!think.isEmpty(commentData)) {
      return;
    }

    return this.ctx.throw(403);
  }
};
