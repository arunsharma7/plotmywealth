migrate((app) => {
    const collection = new Collection({
        name: "plans",
        type: "base",
        fields: [
            {
                name: "name",
                type: "text",
                required: true,
            },
            {
                name: "settings",
                type: "json",
            },
            {
                name: "accounts",
                type: "json",
            },
            {
                name: "income",
                type: "json",
            },
            {
                name: "expenses",
                type: "json",
            },
            {
                name: "liabilities",
                type: "json",
            },
            {
                name: "realAssets",
                type: "json",
            },
            {
                name: "cashFlowPriorities",
                type: "json",
            },
            {
                name: "user",
                type: "relation",
                required: true,
                collectionId: "_pb_users_auth_",
                cascadeDelete: true,
                maxSelect: 1,
            },
            {
                name: "created",
                type: "autodate",
                onCreate: true,
                onUpdate: false,
            },
            {
                name: "updated",
                type: "autodate",
                onCreate: true,
                onUpdate: true,
            }
        ],
        listRule: "@request.auth.id != '' && user = @request.auth.id",
        viewRule: "@request.auth.id != '' && user = @request.auth.id",
        createRule: "@request.auth.id != '' && user = @request.auth.id",
        updateRule: "@request.auth.id != '' && user = @request.auth.id",
        deleteRule: "@request.auth.id != '' && user = @request.auth.id",
    });

    return app.save(collection);
}, (app) => {
    const collection = app.findCollectionByNameOrId("plans");
    if (collection) {
        return app.delete(collection);
    }
});
