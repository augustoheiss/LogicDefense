module.exports = ({ config }) => {
  const isWebExport =
    process.env.EXPO_PUBLIC_PLATFORM === 'web' ||
    process.argv.some(
      (arg, index) =>
        (arg === '--platform' || arg === '-p') && process.argv[index + 1] === 'web'
    ) ||
    process.argv.includes('--web');

  const experiments = {
    ...(config.experiments || {}),
  };

  if (isWebExport) {
    const rawBaseUrl = process.env.SEKUNDO_WEB_BASE_URL;
    if (rawBaseUrl === '' || rawBaseUrl === '/' || rawBaseUrl === 'root') {
      delete experiments.baseUrl;
    } else {
      experiments.baseUrl = rawBaseUrl || '/laboratorio/sekundo';
    }
  } else {
    delete experiments.baseUrl;
  }

  return {
    ...config,
    experiments,
  };
};
