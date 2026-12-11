module.exports = {
  apps: [
    {
      name: "RECHELIST - Next",
      cwd: "/var/www/frontend/rechelist",
      script: "npm",
      args: "start",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
