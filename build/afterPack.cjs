// Gives the program its icon and name without wine, so it can be built on any system.
const fs = require('fs');
const path = require('path');

exports.default = async ({ appOutDir, packager }) => {
  if (packager.platform.name !== 'windows') return;
  const { NtExecutable, NtExecutableResource, Data, Resource } = await import('resedit').then((m) => m.default ?? m);
  const { productName, version, buildVersion } = packager.appInfo;
  const file = path.join(appOutDir, `${productName}.exe`);
  const exe = NtExecutable.from(fs.readFileSync(file), { ignoreCert: true });
  const resources = NtExecutableResource.from(exe);
  const icons = Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico'))).icons.map((i) => i.data);
  for (const group of Resource.IconGroupEntry.fromEntries(resources.entries)) Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, icons);
  const [info] = Resource.VersionInfo.fromEntries(resources.entries);
  const numbers = (buildVersion ?? version).split('.').map(Number);
  info.setFileVersion(numbers[0], numbers[1], numbers[2], 0);
  info.setProductVersion(numbers[0], numbers[1], numbers[2], 0);
  for (const language of info.getAllLanguagesForStringValues()) {
    info.setStringValues(language, { ProductName: productName, FileDescription: productName, CompanyName: productName, LegalCopyright: productName, OriginalFilename: `${productName}.exe`, InternalName: productName });
  }
  info.outputToResourceEntries(resources.entries);
  resources.outputResource(exe);
  fs.writeFileSync(file, Buffer.from(exe.generate()));
};
