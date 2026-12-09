export default function AuthConfigSection() {
  return (
    <div className="bg-white shadow md:rounded-lg">
      <div className="px-4 py-5 md:p-6">
        <h3 className="text-base font-bold leading-6 text-gray-900">
          Authentication Configuration
        </h3>
        <div className="mt-2 max-w-xl text-sm text-gray-500">
          <p>
            Change your own password on your{' '}
            <a
              href="/storykeep/account"
              className="font-bold text-cyan-700 underline hover:text-cyan-900"
            >
              account page
            </a>
            . Additional admins and editors are managed under Site User
            Management.
          </p>
        </div>
        <div className="mt-3 text-xs text-gray-500">
          <p>
            Admin has full access. Editors have limited access to content
            management only.
          </p>
        </div>
      </div>
    </div>
  );
}
