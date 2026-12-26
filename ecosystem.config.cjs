module.exports = {
  apps: [
    {
      name: 'meta-ads-monitor-pro',
      script: 'server.js',
      args: '--prod',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
        HOST: '0.0.0.0',
      },
    },
  ],
};
