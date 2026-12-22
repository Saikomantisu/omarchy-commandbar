import Quickshell.Io
import QtQuick

// Which version of the bin/ helpers runs. Python's is the one that always
// works, so it is used until the Rust one, built in native/, has shown that it
// runs here. Both take the same arguments and give the same answers.
Item {
  id: helpers
  required property string pluginDir
  readonly property string built: helpers.pluginDir + "/native/target/release/"
  property bool useRust: false

  // The command for a helper; its own arguments go after it.
  function command(name, pythonFlags) {
    return helpers.useRust ? [helpers.built + name]
                          : ["python3"].concat(pythonFlags || [], helpers.pluginDir + "/bin/" + name)
  }

  // Not built, or built for another machine: it doesn't start, or exits with
  // something else, and Python stays.
  Process {
    id: probe
    command: [helpers.built + "commandbar-clipboard", "--version"]
    onExited: function(exitCode) { helpers.useRust = exitCode === 0 }
  }

  Component.onCompleted: probe.running = true
}
