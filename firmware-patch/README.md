# WB5 firmware patches

The firmware is based on the customer's Gitee repository:

- Repository: `https://gitee.com/lutherluov/smart-ring-pluss.git`
- Base commit: `f0bbe76` (`first commit`)
- Target hardware: `taiji-pi-s3-pdm` / Guition JC3636W518 V2 / ESP32-S3

Apply the patches in order:

```powershell
git clone https://gitee.com/lutherluov/smart-ring-pluss.git firmware
cd firmware
git checkout f0bbe76
git am ..\firmware-patch\0001-feat-add-secure-WorkBuddy-cloud-push-channel.patch
git am ..\firmware-patch\0002-fix-finalize-WB5-cloud-playback-acknowledgements.patch
```

The patches add the independent WorkBuddy MQTT/TLS channel and finalize playback acknowledgement/state handling while retaining the original Xiaozhi features.

Private device credentials, CA files, generated `sdkconfig` files and compiled firmware binaries are intentionally not stored in GitHub. Configure them with `configure-workbuddy-cloud.ps1`, then build with ESP-IDF 5.5.2.
