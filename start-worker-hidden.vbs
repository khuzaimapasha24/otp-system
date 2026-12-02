Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "c:\Users\M.Khuzaima\Desktop\personal\otp-system"
WshShell.Run "cmd /c node start-worker-live.mjs > worker-live.log 2>&1", 0, False
