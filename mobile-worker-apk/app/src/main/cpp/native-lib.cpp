#include <jni.h>
#include <string>
#include <vector>
#include <cstring>
#include <cstdlib>
#include <unistd.h>
#include <pthread.h>
#include <fcntl.h>
#include <android/log.h>
#include "node.h"

#define LOG_TAG "OtpWorkerNode"

static int g_pipe_fd[2] = {-1, -1};
static std::string g_log_file_path;
static pthread_t g_log_thread;
static bool g_redirect_started = false;

static void* log_reader_thread(void*) {
    char buf[2048];
    ssize_t bytesRead;
    while ((bytesRead = read(g_pipe_fd[0], buf, sizeof(buf) - 1)) > 0) {
        buf[bytesRead] = '\0';
        __android_log_print(ANDROID_LOG_INFO, LOG_TAG, "%s", buf);

        if (!g_log_file_path.empty()) {
            FILE* f = fopen(g_log_file_path.c_str(), "a");
            if (f) {
                fseek(f, 0, SEEK_END);
                long sz = ftell(f);
                if (sz > 512 * 1024) {
                    fclose(f);
                    f = fopen(g_log_file_path.c_str(), "w");
                }
                if (f) {
                    fwrite(buf, 1, static_cast<size_t>(bytesRead), f);
                    fclose(f);
                }
            }
        }
    }
    return nullptr;
}

static void start_stdio_redirect(const std::string& logPath) {
    if (g_redirect_started) return;
    g_redirect_started = true;
    g_log_file_path = logPath;

    setvbuf(stdout, nullptr, _IONBF, 0);
    setvbuf(stderr, nullptr, _IONBF, 0);

    if (pipe(g_pipe_fd) == 0) {
        dup2(g_pipe_fd[1], STDOUT_FILENO);
        dup2(g_pipe_fd[1], STDERR_FILENO);
        pthread_create(&g_log_thread, nullptr, log_reader_thread, nullptr);
        pthread_detach(g_log_thread);
    }
}

extern "C" JNIEXPORT jint JNICALL
Java_com_otpsystem_worker_NodeBridge_startNodeWithArguments(
        JNIEnv* env,
        jobject /* this */,
        jobjectArray arguments,
        jstring logFilePath) {

    const char* logPathChars = logFilePath ? env->GetStringUTFChars(logFilePath, nullptr) : nullptr;
    std::string logPath = logPathChars ? std::string(logPathChars) : "";
    if (logPathChars) {
        env->ReleaseStringUTFChars(logFilePath, logPathChars);
    }

    start_stdio_redirect(logPath);

    jsize argc = env->GetArrayLength(arguments);
    size_t totalSize = 0;
    std::vector<std::string> argStrings;
    argStrings.reserve(argc);

    for (jsize i = 0; i < argc; i++) {
        auto jstr = reinterpret_cast<jstring>(env->GetObjectArrayElement(arguments, i));
        const char* chars = env->GetStringUTFChars(jstr, nullptr);
        argStrings.emplace_back(chars ? chars : "");
        totalSize += argStrings.back().size() + 1;
        env->ReleaseStringUTFChars(jstr, chars);
        env->DeleteLocalRef(jstr);
    }

    // libuv requires argv strings to be stored in a single contiguous memory block
    char* argsBuffer = static_cast<char*>(calloc(totalSize, sizeof(char)));
    std::vector<char*> argv(argc);
    char* currentPos = argsBuffer;

    for (jsize i = 0; i < argc; i++) {
        const std::string& s = argStrings[i];
        memcpy(currentPos, s.c_str(), s.size() + 1);
        argv[i] = currentPos;
        currentPos += s.size() + 1;
    }

    int result = node::Start(argc, argv.data());

    free(argsBuffer);
    return result;
}
