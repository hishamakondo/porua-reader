$ErrorActionPreference = "Stop"

$ndk = "$env:LOCALAPPDATA\Android\Sdk\ndk\28.2.13676358\toolchains\llvm\prebuilt\windows-x86_64\bin"
$jniOut = Join-Path $PSScriptRoot "..\android\app\src\main\jniLibs"
$cargo = "$env:USERPROFILE\.cargo\bin\cargo.exe"

$targets = @(
    @{ Triple = "aarch64-linux-android"; Abi = "arm64-v8a"; Linker = "$ndk\aarch64-linux-android21-clang.cmd"; EnvKey = "CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER" },
    @{ Triple = "armv7-linux-androideabi"; Abi = "armeabi-v7a"; Linker = "$ndk\armv7a-linux-androideabi21-clang.cmd"; EnvKey = "CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER" },
    @{ Triple = "x86_64-linux-android"; Abi = "x86_64"; Linker = "$ndk\x86_64-linux-android21-clang.cmd"; EnvKey = "CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER" }
)

Push-Location $PSScriptRoot
try {
    foreach ($t in $targets) {
        if (-not (Test-Path $t.Linker)) {
            Write-Warning "Skipping $($t.Triple): NDK linker not found at $($t.Linker)"
            continue
        }
        Set-Item -Path "env:$($t.EnvKey)" -Value $t.Linker
        & $cargo build --release --target $t.Triple
        if ($LASTEXITCODE -ne 0) {
            throw "Cargo build failed for $($t.Triple)"
        }
        $destDir = Join-Path $jniOut $t.Abi
        New-Item -ItemType Directory -Force -Path $destDir | Out-Null
        Copy-Item -Force (Join-Path $PSScriptRoot "target\$($t.Triple)\release\libporua_core.so") (Join-Path $destDir "libporua_core.so")
        Write-Host "Built and copied libporua_core.so for $($t.Abi)"
    }
} finally {
    Pop-Location
}
