#include <stdlib.h>
#include <string.h>
#include "include/capi/cef_app_capi.h"

int main(int argc, char **argv) {
    cef_api_hash(CEF_API_VERSION, 0);
    char **switches = calloc((size_t)argc + 3, sizeof(char *));
    if (!switches) return 1;
    memcpy(switches, argv, argc * sizeof(char *));
    switches[argc] = "--use-mock-keychain";
    switches[argc + 1] = "--password-store=basic";
    cef_main_args_t args = {argc + 2, switches};
    int result = cef_execute_process(&args, NULL, NULL);
    free(switches);
    return result;
}
