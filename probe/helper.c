#include "include/capi/cef_app_capi.h"
int main(int argc, char **argv) {
    cef_api_hash(CEF_API_VERSION, 0);
    cef_main_args_t args = {argc, argv};
    return cef_execute_process(&args, NULL, NULL);
}
