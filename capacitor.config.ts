import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.pipnotes.local",
  appName: "Pip",
  webDir: "dist",
  plugins: {
    LocalNotifications: {
      smallIcon: "ic_stat_pip",
      iconColor: "#FFE59A",
    },
    CapacitorSQLite: {
      iosDatabaseLocation: "Library/CapacitorDatabase",
      iosIsEncryption: true,
      iosKeychainPrefix: "pip-notes",
      androidIsEncryption: true,
    },
  },
};

export default config;
