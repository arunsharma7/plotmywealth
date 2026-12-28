// Versions of a plan: a name and what each one changes. Plans saved before this have none.
migrate((app) => {
    const plans = app.findCollectionByNameOrId("plans");
    plans.fields.add(new JSONField({ name: "versions" }));
    app.save(plans);
}, (app) => {
    const plans = app.findCollectionByNameOrId("plans");
    plans.fields.removeByName("versions");
    app.save(plans);
});
