pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        // The release workflow builds bansifywrap from its tag and publishes it
        // to the runner's local Maven repo, so it resolves without waiting on
        // JitPack. JitPack stays for local builds outside CI.
        mavenLocal()
        google()
        mavenCentral()
        maven("https://jitpack.io")
    }
}

rootProject.name = "bansify-mail"
include(":app")
