// Creates the first PocketBase admin from PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD.
// Does nothing once any admin exists, so a password changed in the dashboard stays changed.
// A problem here is logged and never stops the app from starting.
onBootstrap((e) => {
    e.next();

    // Leave command-line use, such as `pocketbase superuser upsert`, alone.
    if ($os.args[1] !== "serve") return;

    const email = $os.getenv("PB_ADMIN_EMAIL").trim();
    const password = $os.getenv("PB_ADMIN_PASSWORD");

    if (email || password) {
        // PocketBase adds this placeholder until a real admin exists.
        const admins = e.app.countRecords("_superusers", $dbx.not($dbx.hashExp({ email: "__pbinstaller@example.com" })));

        if (admins > 0) {
            console.log("Admin login: one already exists, so PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD are ignored. You can remove them.");
        } else if (!email || !password) {
            console.log("Admin login NOT created: set both PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD. Only " + (email ? "PB_ADMIN_EMAIL" : "PB_ADMIN_PASSWORD") + " is set.");
        } else {
            try {
                const admin = new Record(e.app.findCollectionByNameOrId("_superusers"));
                admin.setEmail(email);
                admin.setPassword(password);
                e.app.save(admin);
                console.log("Admin login: created for " + email + ". You can now remove PB_ADMIN_PASSWORD.");
            } catch (err) {
                console.log("Admin login NOT created: " + err);
            }
        }
    }
});
