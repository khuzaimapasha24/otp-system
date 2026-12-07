package com.otpsystem.worker

object NodeBridge {
    init {
        System.loadLibrary("c++_shared")
        System.loadLibrary("node")
        System.loadLibrary("native-lib")
    }

    external fun startNodeWithArguments(arguments: Array<String>, logFilePath: String): Int
}
