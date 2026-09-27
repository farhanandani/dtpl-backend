module.exports = {
  apps: [
    {
      name: 'be-dtpl:4049',
      script: 'dist/main.js',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 4000,
    },
  ],
};
