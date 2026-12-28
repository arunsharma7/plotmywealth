// Lets the sign-in page say what this server can do, without a login and without giving anything away.
routerAdd("GET", "/api/plotmywealth/server", (e) => {
    return e.json(200, { mail: e.app.settings().smtp.enabled });
});
