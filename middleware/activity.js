const { AsyncLocalStorage } = require('async_hooks');
const context = new AsyncLocalStorage();

function activityContext(req, res, next) {
  context.run({ actor: req.session.user || null }, next);
}

function registerActivityHooks(models) {
  const { Activity, User, Ward, Department, Title, Citizen, DirectorAssignment } = models;
  for (const [entity, model] of Object.entries({ user: User, ward: Ward, department: Department, title: Title, citizen: Citizen, director_assignment: DirectorAssignment })) {
    for (const [hook, action] of [['afterCreate', 'create'], ['afterUpdate', 'update'], ['afterDestroy', 'delete'], ['afterRestore', 'restore']]) {
      model.addHook(hook, async (instance, options) => {
        const actor = context.getStore() && context.getStore().actor;
        if (!actor) return;
        await Activity.create({ actorId: actor.id, actorName: actor.fullName, action, entity, entityId: instance.id }, { transaction: options.transaction });
      });
    }
  }
}

module.exports = { activityContext, registerActivityHooks };
