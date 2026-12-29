// The downloaded file is the installer, the same program run from its folder is the app itself.
if (process.env.PORTABLE_EXECUTABLE_FILE || process.argv.includes('--uninstall')) require('./setup');
else require('./main');
